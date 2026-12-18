import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { SceneRect } from "@shared/scene/index.js";
import { roleOf } from "./effects.js";

/**
 * AI 가 그린 표시를 살펴 고칠 만한 곳을 알린다(설계서 11.4절): 글자 넘침, 글자와 다른 것의 겹침, 도형끼리 걸침, 캔버스 밖,
 * 도형 테두리에 닿았지만 붙지 않은 선 끝.
 * 일부러 겹친 배치도 있으니 저장은 막지 않고, 판단은 AI 가 합성 그림을 보고 한다.
 */

type Element = ExcalidrawElement;
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const BOUND_TEXT_PADDING = 5;
/** 선 끝이 도형 테두리에 닿았다고 보는 거리(원본 px) */
const EDGE_REACH = 6;
const LIMIT = 20;

const boxOf = (element: Element): Box => {
  if (element.type === "arrow" || element.type === "line") {
    const points = (element as Element & { points: readonly (readonly [number, number])[] }).points.map(([px, py]) => [element.x + px, element.y + py] as const);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  return { x: Math.min(element.x, element.x + element.width), y: Math.min(element.y, element.y + element.height), w: Math.abs(element.width), h: Math.abs(element.height) };
};

const overlaps = (a: Box, b: Box, margin = 0): boolean => a.x + margin < b.x + b.w && b.x + margin < a.x + a.w && a.y + margin < b.y + b.h && b.y + margin < a.y + a.h;
const contains = (outer: Box, inner: Box): boolean => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.w <= outer.x + outer.w + 0.5 && inner.y + inner.h <= outer.y + outer.h + 0.5;

const isShape = (element: Element): boolean => (element.type === "rectangle" || element.type === "ellipse" || element.type === "diamond") && (roleOf(element) === null || roleOf(element) === "textbox");

/** 점이 상자 테두리 가까이에 있는가 */
function nearEdge([x, y]: readonly [number, number], box: Box): boolean {
  const inside = x >= box.x - EDGE_REACH && x <= box.x + box.w + EDGE_REACH && y >= box.y - EDGE_REACH && y <= box.y + box.h + EDGE_REACH;
  const deep = x > box.x + EDGE_REACH && x < box.x + box.w - EDGE_REACH && y > box.y + EDGE_REACH && y < box.y + box.h - EDGE_REACH;
  return inside && !deep;
}

function segmentHitsBox(ax: number, ay: number, bx: number, by: number, box: Box): boolean {
  // 선분을 잘게 나눠 상자 안에 드는 점이 있는지 본다(글자 상자는 작아 충분하다)
  const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 4));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true;
  }
  return false;
}

/** 살펴본 결과. area 는 캔버스 범위(캔버스가 아니면 null) */
export function checkMarks(all: readonly Element[], area: SceneRect | null): string[] {
  const elements = all.filter((element) => !element.isDeleted);
  const byId = new Map(elements.map((element) => [element.id, element]));
  const texts = elements.filter((element): element is ExcalidrawTextElement => element.type === "text" && roleOf(element) !== "counter");
  const ownerOf = (text: ExcalidrawTextElement): Element | undefined => (text.containerId === null ? undefined : byId.get(text.containerId));
  const nameOf = (element: Element): string => {
    if (element.type === "text") {
      const owner = ownerOf(element as ExcalidrawTextElement);
      const snippet = (element as ExcalidrawTextElement).originalText.replace(/\s+/g, " ").slice(0, 24);
      return owner === undefined ? `text "${snippet}"` : `the label "${snippet}" of ${owner.id}`;
    }
    const label = elements.find((candidate): candidate is ExcalidrawTextElement => candidate.type === "text" && (candidate as ExcalidrawTextElement).containerId === element.id);
    return label === undefined ? element.id : `${element.id} ("${label.originalText.replace(/\s+/g, " ").slice(0, 24)}")`;
  };
  const warnings: string[] = [];
  const warn = (message: string): void => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  // 글자가 도형보다 넓다(줄을 바꿀 수 없는 긴 낱말)
  for (const text of texts) {
    const owner = ownerOf(text);
    if (owner === undefined || owner.type === "arrow") continue;
    const inner = owner.type === "rectangle" ? owner.width - BOUND_TEXT_PADDING * 2 : owner.width * 0.72;
    if (text.width > inner + 1) warn(`${nameOf(text)} is wider than its shape; widen ${owner.id} or shorten the text`);
  }

  // 선 글자가 선보다 길다
  for (const text of texts) {
    const owner = ownerOf(text);
    if (owner?.type !== "arrow") continue;
    const points = (owner as Element & { points: readonly (readonly [number, number])[] }).points;
    const length = points.reduce((sum, point, at) => (at === 0 ? 0 : sum + Math.hypot(point[0] - (points[at - 1] as readonly [number, number])[0], point[1] - (points[at - 1] as readonly [number, number])[1])), 0);
    if (text.width > length * 0.7) warn(`${nameOf(text)} is longer than its line; move the shapes apart or shorten the label`);
  }

  // 글자와 다른 글자·도형·선의 겹침
  const textBoxes = texts.map((text) => ({ text, box: boxOf(text) }));
  textBoxes.forEach(({ text, box }, index) => {
    for (const other of textBoxes.slice(index + 1)) if (overlaps(box, other.box, 1)) warn(`${nameOf(text)} overlaps ${nameOf(other.text)}`);
    const owner = ownerOf(text);
    for (const shape of elements.filter(isShape)) {
      if (shape.id === owner?.id) continue;
      const shapeBox = boxOf(shape);
      if (overlaps(box, shapeBox, 1) && !contains(shapeBox, box)) warn(`${nameOf(text)} crosses the edge of ${nameOf(shape)}`);
    }
    for (const line of elements.filter((element) => element.type === "arrow" || element.type === "line")) {
      if (line.id === owner?.id || roleOf(line) === "highlight") continue;
      const points = (line as Element & { points: readonly (readonly [number, number])[] }).points;
      const hit = points.some((point, at) => {
        const next = points[at + 1];
        return next !== undefined && segmentHitsBox(line.x + point[0], line.y + point[1], line.x + next[0], line.y + next[1], box);
      });
      if (hit) warn(`line ${nameOf(line)} runs through ${nameOf(text)}`);
    }
  });

  // 도형끼리 걸침(한쪽이 다른 쪽을 감싸면 묶음이라 괜찮다)
  const shapes = elements.filter(isShape);
  shapes.forEach((shape, index) => {
    const a = boxOf(shape);
    for (const other of shapes.slice(index + 1)) {
      const b = boxOf(other);
      if (overlaps(a, b, 1) && !contains(a, b) && !contains(b, a)) warn(`${nameOf(shape)} and ${nameOf(other)} partly overlap`);
    }
  });

  // 끝이 도형 테두리에 닿았지만 붙지 않은 선(도형을 옮겨도 따라가지 않는다)
  for (const line of elements.filter((element) => element.type === "arrow" || element.type === "line")) {
    if (roleOf(line) === "highlight") continue;
    const points = (line as Element & { points: readonly (readonly [number, number])[] }).points;
    const ends = [
      { at: points[0], bound: (line as Element & { startBinding?: unknown }).startBinding },
      { at: points.at(-1), bound: (line as Element & { endBinding?: unknown }).endBinding },
    ];
    for (const { at, bound } of ends) {
      if (at === undefined || (bound !== null && bound !== undefined)) continue;
      const touched = shapes.find((shape) => nearEdge([line.x + at[0], line.y + at[1]], boxOf(shape)));
      if (touched !== undefined) warn(`an end of ${nameOf(line)} touches ${nameOf(touched)} but isn't attached to it, so it stays put when ${touched.id} moves`);
    }
  }

  if (area !== null) {
    for (const element of elements) {
      if (element.type === "text" && (element as ExcalidrawTextElement).containerId !== null) continue;
      if (!contains(area, boxOf(element))) warn(`${nameOf(element)} goes outside the canvas (${area.w}×${area.h})`);
    }
  }
  return warnings.length > LIMIT ? [...warnings.slice(0, LIMIT), `…and ${warnings.length - LIMIT} more`] : warnings;
}
