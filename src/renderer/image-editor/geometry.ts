import type { Point, Scene, SceneRect, Shape } from "@shared/scene/index.js";
import { textBox } from "./render-scene.js";
import { FILL_OPACITY, HIGHLIGHT_OPACITY, levelValue, type ToolId, type ToolSettings } from "./tools.js";

/** 도형 계산: 끌어서 만들기, Shift 고정, 클릭 판정, 옮기기, 크기 바꾸기. 좌표는 원본 이미지 기준이다. */

let measureContext: CanvasRenderingContext2D | null = null;
function measurer(): CanvasRenderingContext2D {
  measureContext ??= document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  return measureContext;
}

export function rectFromPoints(a: Point, b: Point): SceneRect {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}

/** Shift: 선·화살표는 45° 단위, 사각형류는 정사각형·정원. */
export function constrain(tool: ToolId, start: Point, end: Point): Point {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (tool === "line" || tool === "arrow") {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const length = Math.hypot(dx, dy);
    return [start[0] + Math.cos(angle) * length, start[1] + Math.sin(angle) * length];
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return [start[0] + Math.sign(dx || 1) * side, start[1] + Math.sign(dy || 1) * side];
}

const round = (value: number): number => Math.round(value * 10) / 10;
const roundPoint = (point: Point): Point => [round(point[0]), round(point[1])];

/** 끌기가 끝난 모양. 너무 작으면(실수 클릭) null. */
export function shapeFromDrag(tool: ToolId, points: readonly Point[], settings: ToolSettings, scene: Scene): Shape | null {
  const start = points[0];
  const end = points[points.length - 1];
  if (start === undefined || end === undefined) return null;
  const rect = rectFromPoints(start, end);
  const tiny = rect.w < 3 && rect.h < 3;
  const box = { x: round(rect.x), y: round(rect.y), w: round(Math.max(rect.w, 1)), h: round(Math.max(rect.h, 1)) };
  const width = levelValue("width", settings.level, scene);
  const fill = settings.fill === "none" ? { fill: null } : { fill: settings.color, fillOpacity: FILL_OPACITY };
  switch (tool) {
    case "rect":
      return tiny ? null : { type: "rect", ...box, stroke: settings.color, width, ...fill };
    case "ellipse":
      return tiny ? null : { type: "ellipse", cx: round(box.x + box.w / 2), cy: round(box.y + box.h / 2), rx: round(box.w / 2), ry: round(box.h / 2), stroke: settings.color, width, ...fill };
    case "line":
    case "arrow":
      return tiny ? null : { type: tool, points: [roundPoint(start), roundPoint(end)], stroke: settings.color, width };
    case "pen":
      return points.length < 2 || tiny ? null : { type: "pen", points: points.map(roundPoint), stroke: settings.color, width };
    case "highlight":
      return tiny ? null : { type: "highlight", ...box, fill: settings.color, opacity: HIGHLIGHT_OPACITY };
    case "mosaic":
      return tiny ? null : { type: "mosaic", ...box, block: levelValue("block", settings.level, scene) };
    case "blur":
      return tiny ? null : { type: "blur", ...box, radius: levelValue("radius", settings.level, scene) };
    default:
      return null;
  }
}

export function boundsOf(shape: Shape): SceneRect {
  switch (shape.type) {
    case "ellipse":
      return { x: shape.cx - shape.rx, y: shape.cy - shape.ry, w: shape.rx * 2, h: shape.ry * 2 };
    case "line":
    case "arrow":
    case "pen": {
      const xs = shape.points.map((point) => point[0]);
      const ys = shape.points.map((point) => point[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    case "text":
      return textBox(measurer(), shape);
    case "counter":
      return { x: shape.cx - shape.size, y: shape.cy - shape.size, w: shape.size * 2, h: shape.size * 2 };
    default:
      return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
  }
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

const inside = (point: Point, rect: SceneRect, margin: number): boolean =>
  point[0] >= rect.x - margin && point[0] <= rect.x + rect.w + margin && point[1] >= rect.y - margin && point[1] <= rect.y + rect.h + margin;

/** 그 점을 누르면 이 도형이 잡히는가. tolerance 는 원본 좌표 기준 여유. */
export function hits(shape: Shape, point: Point, tolerance: number): boolean {
  switch (shape.type) {
    case "line":
    case "arrow":
    case "pen":
      return shape.points.some((current, index) => {
        const next = shape.points[index + 1];
        return next !== undefined && distanceToSegment(point, current, next) <= shape.width / 2 + tolerance;
      });
    case "rect": {
      if (shape.fill !== null) return inside(point, shape, tolerance);
      const edge = shape.width / 2 + tolerance;
      return inside(point, shape, edge) && !inside(point, { x: shape.x + edge, y: shape.y + edge, w: shape.w - edge * 2, h: shape.h - edge * 2 }, 0);
    }
    case "ellipse": {
      const nx = (point[0] - shape.cx) / shape.rx;
      const ny = (point[1] - shape.cy) / shape.ry;
      const distance = Math.hypot(nx, ny);
      if (shape.fill !== null) return distance <= 1 + tolerance / Math.min(shape.rx, shape.ry);
      return Math.abs(distance - 1) * Math.min(shape.rx, shape.ry) <= shape.width / 2 + tolerance;
    }
    default:
      return inside(point, boundsOf(shape), tolerance);
  }
}

/** 위에 그려진 것부터 찾는다. */
export function shapeAt(shapes: readonly Shape[], point: Point, tolerance: number): number | null {
  for (let index = shapes.length - 1; index >= 0; index -= 1) {
    const shape = shapes[index];
    if (shape !== undefined && hits(shape, point, tolerance)) return index;
  }
  return null;
}

export function translate(shape: Shape, dx: number, dy: number): Shape {
  switch (shape.type) {
    case "ellipse":
      return { ...shape, cx: round(shape.cx + dx), cy: round(shape.cy + dy) };
    case "counter":
      return { ...shape, cx: round(shape.cx + dx), cy: round(shape.cy + dy) };
    case "line":
    case "arrow":
    case "pen":
      return { ...shape, points: shape.points.map(([x, y]) => [round(x + dx), round(y + dy)] as Point) };
    default:
      return { ...shape, x: round(shape.x + dx), y: round(shape.y + dy) };
  }
}

/** 크기 바꾸기 손잡이. 선·화살표는 양 끝, 사각형류는 네 모서리. 자유 펜·텍스트·번호는 옮기기만 한다. */
export type Handle = { readonly kind: "end"; readonly index: number } | { readonly kind: "corner"; readonly corner: 0 | 1 | 2 | 3 };

export function handlesOf(shape: Shape): readonly { readonly handle: Handle; readonly point: Point }[] {
  switch (shape.type) {
    case "line":
    case "arrow":
      return shape.points.map((point, index) => ({ handle: { kind: "end", index }, point }));
    case "pen":
    case "text":
    case "counter":
      return [];
    default: {
      const box = boundsOf(shape);
      const corners: Point[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
      return corners.map((point, corner) => ({ handle: { kind: "corner", corner: corner as 0 | 1 | 2 | 3 }, point }));
    }
  }
}

export function resize(shape: Shape, handle: Handle, point: Point): Shape {
  if (handle.kind === "end") {
    if (shape.type !== "line" && shape.type !== "arrow") return shape;
    return { ...shape, points: shape.points.map((current, index) => (index === handle.index ? roundPoint(point) : current)) };
  }
  const box = boundsOf(shape);
  const corners: readonly Point[] = [[box.x + box.w, box.y + box.h], [box.x, box.y + box.h], [box.x, box.y], [box.x + box.w, box.y]];
  const opposite = corners[handle.corner] ?? corners[0] ?? [0, 0];
  const rect = rectFromPoints(opposite, point);
  const next = { x: round(rect.x), y: round(rect.y), w: round(Math.max(rect.w, 2)), h: round(Math.max(rect.h, 2)) };
  switch (shape.type) {
    case "ellipse":
      return { ...shape, cx: round(next.x + next.w / 2), cy: round(next.y + next.h / 2), rx: round(next.w / 2), ry: round(next.h / 2) };
    case "rect":
    case "highlight":
    case "mosaic":
    case "blur":
      return { ...shape, ...next };
    default:
      return shape;
  }
}
