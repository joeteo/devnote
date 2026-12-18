import type { SceneElement, SceneV1 } from "./index.js";
import { DEFAULT_HIGHLIGHT_OPACITY } from "./marks.js";
import type { ArrowHead, ConnectorKind, FillMode, LineStyle, Mark, MarkAnchor, MarkPoint, MarkTarget, Side, TextAlign, TextVerticalAlign } from "./marks.js";

/**
 * scene.json 의 표시 요소를 AI 가 읽는 표시 목록(marks.ts)으로 옮긴다. 순수 변환이라 MCP(Node)와 화면이 같이 쓴다.
 * 번호(동그라미+숫자)·텍스트 상자(상자+글)는 요소 둘이 표시 하나다. 표시 ID 는 동그라미·상자 요소의 ID 다.
 */

/** 표시 형식으로 옮길 수 없는 것(손그림·마름모 등). 옮기기·지우기만 된다 */
export interface OtherMark {
  readonly type: "other";
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type MarkView = (Mark | OtherMark) & { readonly id: string };

type Element = SceneElement;

const num = (element: Element, key: string): number => {
  const value = element[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
};
const str = (element: Element, key: string): string | null => {
  const value = element[key];
  return typeof value === "string" ? value : null;
};
const round = (value: number): number => Math.round(value);

export function roleOfElement(element: Element): string | null {
  const data = element["customData"] as { readonly devnote?: unknown } | undefined;
  return typeof data?.devnote === "string" ? data.devnote : null;
}

const isLive = (element: Element): boolean => element["isDeleted"] !== true;
const groupOf = (element: Element): string | undefined => (element["groupIds"] as readonly string[] | undefined)?.at(-1);
const hex = (color: string | null): string | undefined => (color !== null && /^#[0-9a-f]{6}/i.test(color) ? color.slice(0, 7).toLowerCase() : undefined);
const nullableHex = (color: string | null): string | null => hex(color) ?? null;

function lineStyleOf(element: Element): LineStyle {
  const style = str(element, "strokeStyle");
  return style === "dashed" || style === "dotted" ? style : "solid";
}

function fillOf(element: Element): { readonly fill: FillMode; readonly fill_color?: string } {
  const background = str(element, "backgroundColor") ?? "transparent";
  if (background === "transparent" || hex(background) === undefined) return { fill: "none" };
  return { fill: /^#[0-9a-f]{6}40$/i.test(background) ? "translucent" : "solid", fill_color: hex(background) as string };
}

/** 선 요소의 점(장면 좌표) */
export function absolutePoints(element: Element): MarkPoint[] {
  const points = (element["points"] as readonly (readonly [number, number])[] | undefined) ?? [];
  return points.map(([px, py]) => [round(num(element, "x") + px), round(num(element, "y") + py)]);
}

/** 요소가 차지하는 범위(선은 점들의 범위) */
export function elementBox(element: Element): { x: number; y: number; w: number; h: number } {
  if (Array.isArray(element["points"])) {
    const points = absolutePoints(element);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y) };
  }
  const width = num(element, "width");
  const height = num(element, "height");
  return { x: round(Math.min(num(element, "x"), num(element, "x") + width)), y: round(Math.min(num(element, "y"), num(element, "y") + height)), w: round(Math.abs(width)) || 1, h: round(Math.abs(height)) || 1 };
}

/** 번호 동그라미의 숫자 요소 */
export function counterLabel(elements: readonly Element[], circle: Element): Element | undefined {
  const group = groupOf(circle);
  return elements.find((element) => isLive(element) && element.type === "text" && roleOfElement(element) === "counter" && group !== undefined && (element["groupIds"] as readonly string[]).includes(group));
}

/** 상자 안 글 */
export function boundText(elements: readonly Element[], container: Element): Element | undefined {
  return elements.find((element) => isLive(element) && element.type === "text" && element["containerId"] === container.id);
}

/** 이 요소가 다른 표시의 한 부분(번호 숫자·상자 글)이면 그 표시의 주 요소 */
export function ownerOf(elements: readonly Element[], element: Element): Element {
  if (element.type === "text" && roleOfElement(element) === "counter") {
    const group = groupOf(element);
    const circle = elements.find((candidate) => isLive(candidate) && candidate.type === "ellipse" && roleOfElement(candidate) === "counter" && group !== undefined && (candidate["groupIds"] as readonly string[]).includes(group));
    if (circle !== undefined) return circle;
  }
  const container = str(element, "containerId");
  if (element.type === "text" && container !== null) return elements.find((candidate) => candidate.id === container && isLive(candidate)) ?? element;
  return element;
}

/** 표시 하나를 이루는 요소들(주 요소가 앞) */
export function partsOf(elements: readonly Element[], owner: Element): Element[] {
  const role = roleOfElement(owner);
  const part = role === "counter" ? counterLabel(elements, owner) : boundText(elements, owner);
  return part === undefined ? [owner] : [owner, part];
}

/** 표시의 주 요소인가(번호 숫자·상자 글은 아니다) */
function isOwner(elements: readonly Element[], element: Element): boolean {
  return ownerOf(elements, element) === element;
}

/** 도형·선 안 글자 칸 */
function labelView(elements: readonly Element[], element: Element, withAlign: boolean): Record<string, unknown> {
  const text = boundText(elements, element);
  if (text === undefined) return {};
  const label = str(text, "originalText") ?? str(text, "text") ?? "";
  if (label === "") return {};
  return {
    label,
    size: round(num(text, "fontSize")),
    ...(hex(str(text, "strokeColor")) === undefined ? {} : { text_color: hex(str(text, "strokeColor")) as string }),
    ...(withAlign ? { align: (str(text, "textAlign") ?? "center") as TextAlign, valign: (str(text, "verticalAlign") ?? "middle") as TextVerticalAlign } : {}),
  };
}

const isRounded = (element: Element): boolean => element["roundness"] !== null && element["roundness"] !== undefined;

interface ConnectorInfo {
  readonly connector?: unknown;
  readonly sides?: unknown;
  readonly spots?: unknown;
  readonly curve?: unknown;
}

/** 연결선 칸: 종류, 묶인 끝, 곡선 휨 */
function connectorView(element: Element): Record<string, unknown> | null {
  const data = element["customData"] as ConnectorInfo | undefined;
  const kind = data?.connector;
  if (kind !== "straight" && kind !== "elbow" && kind !== "curved") return null;
  const sides = Array.isArray(data?.sides) ? (data.sides as unknown[]) : [];
  const spots = Array.isArray(data?.spots) ? (data.spots as unknown[]) : [];
  const anchor = (key: string, index: number): MarkAnchor | undefined => {
    const binding = element[key] as { readonly elementId?: unknown } | null | undefined;
    if (typeof binding?.elementId !== "string") return undefined;
    const side = sides[index];
    const spot = spots[index];
    if (typeof side !== "string") return { id: binding.elementId };
    // 가운데(기본)는 적지 않는다
    return typeof spot === "number" && Math.abs(spot - 0.5) > 0.001 ? { id: binding.elementId, side: side as Side, at: Math.round(spot * 1000) / 1000 } : { id: binding.elementId, side: side as Side };
  };
  const from = anchor("startBinding", 0);
  const to = anchor("endBinding", 1);
  const curve = Array.isArray(data?.curve) ? (data.curve as unknown[]) : [];
  const single = curve.length === 1 && Array.isArray(curve[0]) ? (curve[0] as unknown[]) : null;
  const bend = single !== null && single[0] === 0.5 && typeof single[1] === "number" ? Math.round(single[1] * 1000) / 1000 : undefined;
  return { kind: kind as ConnectorKind, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }), ...(bend === undefined ? {} : { bend }) };
}

function viewOf(elements: readonly Element[], element: Element): MarkView {
  const id = element.id;
  const role = roleOfElement(element);
  const box = elementBox(element);
  const color = hex(str(element, "strokeColor"));
  const width = num(element, "strokeWidth");
  const other = (kind: string): MarkView => ({ id, type: "other", kind, ...box });
  if (element.type === "image") {
    // 넣은 그림: 자르기는 그림 픽셀로 보인다
    const crop = element["crop"] as { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null | undefined;
    return {
      id,
      type: "picture",
      x: round(num(element, "x")),
      y: round(num(element, "y")),
      w: round(Math.abs(num(element, "width"))),
      h: round(Math.abs(num(element, "height"))),
      ...(crop === null || crop === undefined ? {} : { crop: [round(crop.x), round(crop.y), round(crop.width), round(crop.height)] as const }),
    };
  }
  if (role === "counter" && element.type === "ellipse") {
    const label = counterLabel(elements, element);
    const number = label === undefined ? Number.NaN : Number.parseInt(str(label, "text") ?? "", 10);
    return {
      id,
      type: "counter",
      x: round(num(element, "x") + num(element, "width") / 2),
      y: round(num(element, "y") + num(element, "height") / 2),
      ...(Number.isFinite(number) ? { number } : {}),
      size: round(num(element, "width") / 2),
      ...(hex(str(element, "backgroundColor")) === undefined ? {} : { color: hex(str(element, "backgroundColor")) as string }),
      ...(label === undefined || hex(str(label, "strokeColor")) === undefined ? {} : { text_color: hex(str(label, "strokeColor")) as string }),
    };
  }
  if (role === "textbox") {
    const text = boundText(elements, element);
    return {
      id,
      type: "text",
      ...box,
      text: text === undefined ? "" : (str(text, "originalText") ?? str(text, "text") ?? ""),
      ...(text === undefined ? {} : { size: round(num(text, "fontSize")) }),
      ...(text === undefined || hex(str(text, "strokeColor")) === undefined ? {} : { color: hex(str(text, "strokeColor")) as string }),
      background: nullableHex(str(element, "backgroundColor")),
      border: nullableHex(str(element, "strokeColor")),
      ...(text === undefined ? {} : { align: (str(text, "textAlign") ?? "left") as TextAlign, valign: (str(text, "verticalAlign") ?? "middle") as TextVerticalAlign }),
      ...(isRounded(element) ? { rounded: true } : {}),
    };
  }
  if (role === "highlight") {
    // 띠(선)는 굵기만큼, 예전 형광펜(손그림)은 엔진 배율만큼 두껍다
    const band = width * (element.type === "freedraw" ? 5 : 1);
    const points = absolutePoints(element);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const x = Math.min(...xs) - band / 2;
    const y = Math.min(...ys) - band / 2;
    const opacity = num(element, "opacity");
    return {
      id,
      type: "highlight",
      x: round(x),
      y: round(y),
      w: round(Math.max(...xs) + band / 2 - x),
      h: round(Math.max(...ys) + band / 2 - y),
      ...(color === undefined ? {} : { color }),
      ...(opacity === DEFAULT_HIGHLIGHT_OPACITY || opacity === 0 ? {} : { opacity }),
    };
  }
  if (role === "spotlight") {
    const fade = (element["customData"] as { readonly strength?: unknown } | undefined)?.strength;
    return { id, type: "spotlight", ...box, ...(typeof fade === "number" ? { fade: round(fade) } : {}) };
  }
  if (role === "mosaic" || role === "blur") {
    const strength = (element["customData"] as { readonly strength?: unknown } | undefined)?.strength;
    return { id, type: role, ...box, ...(typeof strength === "number" ? { strength: round(strength) } : {}) };
  }
  switch (element.type) {
    case "rectangle":
    case "ellipse":
    case "diamond":
      return {
        id,
        type: element.type === "rectangle" ? "rect" : element.type,
        ...box,
        ...(color === undefined ? {} : { color }),
        width: round(width * 100) / 100,
        line: lineStyleOf(element),
        ...fillOf(element),
        ...(element.type !== "ellipse" && isRounded(element) ? { rounded: true } : {}),
        ...labelView(elements, element, true),
      } as MarkView;
    case "arrow": {
      const connector = connectorView(element);
      const common = { id, points: absolutePoints(element), ...(color === undefined ? {} : { color }), width: round(width * 100) / 100, line: lineStyleOf(element), ...(connector ?? {}), ...labelView(elements, element, false) };
      if (role === "line") return { ...common, type: "line" } as MarkView;
      const start = str(element, "startArrowhead");
      const end = str(element, "endArrowhead");
      const head: ArrowHead = end === "circle" || start === "circle" ? "circle" : end === "triangle" || start === "triangle" ? "triangle" : "arrow";
      return { ...common, type: "arrow", both_ends: start !== null, head } as MarkView;
    }
    case "line":
      return { id, type: "line", points: absolutePoints(element), ...(color === undefined ? {} : { color }), width: round(width * 100) / 100, line: lineStyleOf(element) };
    case "freedraw":
      return other("pen");
    default:
      return other(element.type);
  }
}

/** 장면의 표시 목록(그린 순서) */
export function markViews(elements: readonly SceneElement[]): MarkView[] {
  const live = elements.filter(isLive);
  return live.filter((element) => isOwner(live, element)).map((element) => viewOf(live, element));
}

/** 버전 1 장면(앱이 예전에 쓰던 도형 목록)의 표시. 요소 ID 가 없어 ID 칸이 비고, 한 번 고치면 생긴다 */
export function markViewsOfV1(scene: SceneV1): MarkView[] {
  return scene.shapes.map((shape, index): MarkView => {
    const id = `v1-${index}`;
    switch (shape.type) {
      case "rect":
        return { id, type: "rect", x: shape.x, y: shape.y, w: shape.w, h: shape.h, ...(shape.stroke === null ? {} : { color: shape.stroke }), width: shape.width };
      case "ellipse":
        return { id, type: "ellipse", x: shape.cx - shape.rx, y: shape.cy - shape.ry, w: shape.rx * 2, h: shape.ry * 2, ...(shape.stroke === null ? {} : { color: shape.stroke }), width: shape.width };
      case "line":
      case "arrow":
        return { id, type: shape.type, points: shape.points, color: shape.stroke, width: shape.width };
      case "pen": {
        const xs = shape.points.map(([x]) => x);
        const ys = shape.points.map(([, y]) => y);
        return { id, type: "other", kind: "pen", x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) || 1, h: Math.max(...ys) - Math.min(...ys) || 1 };
      }
      case "highlight":
        return { id, type: "highlight", x: shape.x, y: shape.y, w: shape.w, h: shape.h, color: shape.fill };
      case "text":
        return { id, type: "text", x: shape.x, y: shape.y, text: shape.text, size: shape.size, color: shape.color, background: shape.background };
      case "counter":
        return { id, type: "counter", x: shape.cx, y: shape.cy, number: shape.value, size: shape.size, color: shape.fill, text_color: shape.textColor };
      case "mosaic":
        return { id, type: "mosaic", x: shape.x, y: shape.y, w: shape.w, h: shape.h, strength: shape.block };
      case "blur":
        return { id, type: "blur", x: shape.x, y: shape.y, w: shape.w, h: shape.h, strength: shape.radius };
    }
  });
}

/** 가리킨 표시의 주 요소. 못 찾거나 번호가 여럿이면 까닭을 던진다 */
export function resolveTarget(elements: readonly SceneElement[], target: MarkTarget): SceneElement {
  const live = elements.filter(isLive);
  if (typeof target === "number") {
    const circles = live.filter((element) => element.type === "ellipse" && roleOfElement(element) === "counter" && Number.parseInt(str(counterLabel(live, element) ?? element, "text") ?? "", 10) === target);
    if (circles.length === 0) throw new Error(`no counter numbered ${target}`);
    if (circles.length > 1) throw new Error(`${circles.length} counters are numbered ${target}; use the mark ID from read_image_marks instead`);
    return circles[0] as SceneElement;
  }
  const element = live.find((candidate) => candidate.id === target);
  if (element === undefined) throw new Error(`no mark with ID ${target}. Read the current IDs with read_image_marks`);
  return ownerOf(live, element);
}

/** 다음 번호 = 그림에 남은 번호 중 가장 큰 것 + 1 (편집기와 같다) */
export function nextCounterValue(elements: readonly SceneElement[]): number {
  let highest = 0;
  for (const element of elements) {
    if (!isLive(element) || element.type !== "text" || roleOfElement(element) !== "counter") continue;
    const value = Number.parseInt(str(element, "text") ?? "", 10);
    if (Number.isFinite(value)) highest = Math.max(highest, value);
  }
  return highest + 1;
}
