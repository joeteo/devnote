import type { ExcalidrawElement, ExcalidrawLinearElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { ConnectorKind, Side } from "@shared/scene/marks.js";

/**
 * 연결선(설계서 5.7): 끝이 도형에 묶인 화살표·선의 경로를 계산한다. 엔진 없이 도는 순수 계산이라 편집기와 표시 그리기가 같이 쓴다.
 * 선 끝은 도형의 연결점(네 변의 가운데, 마름모는 꼭짓점)에 붙는다(PPT 연결선). 꺾인 선은 직각으로, 곡선은 묶인 변에서 수직으로 나가 S자·호로 휜다.
 * 사용자가 끈 곡선 점과 꺾인 선 마디의 자리는 두 끝에 대한 비율로 둔다(도형을 옮겨도 모양이 따라간다).
 */

type Element = ExcalidrawElement;
export type Pt = readonly [number, number];

/** 꺾인 선 마디 하나의 자리: 두 끝 사이 비율, 두 끝이 한 줄이면 쓰는 시작점에서의 거리 */
export type Bend = readonly [ratio: number, offset: number];

/**
 * 연결선 정보(customData). curve 는 사용자가 정한 곡선 점들 [t, n]: 두 끝을 잇는 선 위 비율 t, 오른쪽으로 떨어진 비율 n.
 * bends 는 꺾인 선 마디마다 사용자가 옮긴 자리(옮기지 않은 마디는 null). 마디 수가 바뀌면(길이 달라지면) 버린다
 */
export interface ConnectorData {
  readonly kind: ConnectorKind;
  readonly sides: readonly [Side | null, Side | null];
  readonly curve: readonly Pt[];
  readonly bends: readonly (Bend | null)[];
}

const NO_SIDES: readonly [null, null] = [null, null];

export function connectorOf(element: Element): ConnectorData | null {
  if (element.type !== "arrow" || element.isDeleted) return null;
  const data = element.customData as { connector?: unknown; sides?: unknown; curve?: unknown; bends?: unknown } | undefined;
  const kind = data?.connector;
  if (kind !== "straight" && kind !== "elbow" && kind !== "curved") return null;
  const sides = Array.isArray(data?.sides) && data.sides.length === 2 ? (data.sides.map((side) => (typeof side === "string" ? side : null)) as [Side | null, Side | null]) : NO_SIDES;
  const pair = (value: unknown): value is Pt => Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === "number" && Number.isFinite(part));
  const curve = Array.isArray(data?.curve) ? data.curve.filter(pair) : [];
  const bends = Array.isArray(data?.bends) ? data.bends.map((bend: unknown) => (pair(bend) ? bend : null)) : [];
  return { kind, sides, curve, bends };
}

/** customData 에 연결선 정보를 더한다(다른 칸은 그대로) */
export function withConnector(customData: Record<string, unknown> | undefined, data: ConnectorData): Record<string, unknown> {
  return { ...(customData ?? {}), connector: data.kind, sides: [...data.sides], curve: data.curve.map(([t, n]) => [t, n]), bends: data.bends.map((bend) => (bend === null ? null : [bend[0], bend[1]])) };
}

/** 선 끝을 묶을 수 있는 도형 */
export function isBindable(element: Element): boolean {
  return !element.isDeleted && (element.type === "rectangle" || element.type === "ellipse" || element.type === "diamond");
}

interface ShapeBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly type: string;
}

const boxOf = (element: Element): ShapeBox => ({ x: Math.min(element.x, element.x + element.width), y: Math.min(element.y, element.y + element.height), w: Math.abs(element.width), h: Math.abs(element.height), type: element.type });
const centerOf = (box: ShapeBox): Pt => [box.x + box.w / 2, box.y + box.h / 2];
const add = (a: Pt, b: Pt, scale = 1): Pt => [a[0] + b[0] * scale, a[1] + b[1] * scale];
const distance = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function normalOf(side: Side): Pt {
  switch (side) {
    case "top":
      return [0, -1];
    case "right":
      return [1, 0];
    case "bottom":
      return [0, 1];
    case "left":
      return [-1, 0];
  }
}

function sidePoint(box: ShapeBox, side: Side): Pt {
  const [cx, cy] = centerOf(box);
  switch (side) {
    case "top":
      return [cx, box.y];
    case "right":
      return [box.x + box.w, cy];
    case "bottom":
      return [cx, box.y + box.h];
    case "left":
      return [box.x, cy];
  }
}

/** 두 도형의 자리로 정한 변: 가로로 더 떨어졌으면 왼쪽·오른쪽 변, 아니면 위·아래 변 */
export function autoSides(from: ShapeBox, to: Pt, toBox: ShapeBox | null): [Side, Side] {
  const [fx, fy] = centerOf(from);
  const [tx, ty] = toBox === null ? to : centerOf(toBox);
  const halfW = from.w / 2 + (toBox?.w ?? 0) / 2;
  const halfH = from.h / 2 + (toBox?.h ?? 0) / 2;
  const dx = tx - fx;
  const dy = ty - fy;
  if (Math.abs(dx) / Math.max(1, halfW) >= Math.abs(dy) / Math.max(1, halfH)) return dx >= 0 ? ["right", "left"] : ["left", "right"];
  return dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
}

/** 도형 가운데에서 target 쪽으로 그은 선이 테두리와 만나는 점 */
function boundaryToward(box: ShapeBox, target: Pt): Pt {
  const [cx, cy] = centerOf(box);
  const dx = target[0] - cx;
  const dy = target[1] - cy;
  if (dx === 0 && dy === 0) return [cx, cy];
  const rx = Math.max(1, box.w / 2);
  const ry = Math.max(1, box.h / 2);
  let t: number;
  if (box.type === "ellipse") t = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  else if (box.type === "diamond") t = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
  else t = Math.min(dx === 0 ? Infinity : rx / Math.abs(dx), dy === 0 ? Infinity : ry / Math.abs(dy));
  return [cx + dx * t, cy + dy * t];
}

/** 묶이지 않은 끝의 방향: 다른 끝을 향하는 주된 축 */
function freeNormal(at: Pt, other: Pt): Pt {
  const dx = other[0] - at[0];
  const dy = other[1] - at[1];
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
}

const horizontal = (normal: Pt): boolean => normal[1] === 0;

/** 같은 점·한 줄 위 가운데 점을 뺀다 */
function simplify(points: readonly Pt[]): Pt[] {
  const unique = points.filter((point, index) => index === 0 || distance(point, points[index - 1] as Pt) > 0.01);
  return unique.filter((point, index) => {
    const before = unique[index - 1];
    const after = unique[index + 1];
    if (before === undefined || after === undefined) return true;
    return !((Math.abs(before[0] - point[0]) < 0.01 && Math.abs(after[0] - point[0]) < 0.01) || (Math.abs(before[1] - point[1]) < 0.01 && Math.abs(after[1] - point[1]) < 0.01));
  });
}

/** 꺾인 선: 각 끝에서 변에 수직으로 나가 직각으로 잇는다 */
export function elbowRoute(start: Pt, startNormal: Pt, end: Pt, endNormal: Pt, reach: number): Pt[] {
  const out = add(start, startNormal, reach);
  const into = add(end, endNormal, reach);
  const facing = (a: Pt, normal: Pt, b: Pt): boolean => (horizontal(normal) ? Math.sign(b[0] - a[0]) === normal[0] : Math.sign(b[1] - a[1]) === normal[1]);
  let middle: Pt[];
  if (horizontal(startNormal) && horizontal(endNormal)) {
    if (facing(start, startNormal, end) && facing(end, endNormal, start)) {
      const x = (start[0] + end[0]) / 2;
      middle = [[x, start[1]], [x, end[1]]];
    } else {
      const y = (start[1] + end[1]) / 2;
      middle = [out, [out[0], y], [into[0], y], into];
    }
  } else if (!horizontal(startNormal) && !horizontal(endNormal)) {
    if (facing(start, startNormal, end) && facing(end, endNormal, start)) {
      const y = (start[1] + end[1]) / 2;
      middle = [[start[0], y], [end[0], y]];
    } else {
      const x = (start[0] + end[0]) / 2;
      middle = [out, [x, out[1]], [x, into[1]], into];
    }
  } else {
    const corner: Pt = horizontal(startNormal) ? [end[0], start[1]] : [start[0], end[1]];
    middle = facing(start, startNormal, corner) && facing(end, endNormal, corner) ? [corner] : horizontal(startNormal) ? [out, [out[0], into[1]], into] : [out, [into[0], out[1]], into];
  }
  return simplify([start, ...middle, end]);
}

/** 마디 자리 → 좌표 값(axis 0: x, 1: y) */
function bendValue(start: Pt, end: Pt, axis: 0 | 1, [ratio, offset]: Bend): number {
  const span = end[axis] - start[axis];
  return Math.abs(span) >= 1 ? start[axis] + ratio * span : start[axis] + offset;
}

/** 좌표 값 → 마디 자리 */
export function bendOf(start: Pt, end: Pt, axis: 0 | 1, value: number): Bend {
  const span = end[axis] - start[axis];
  return [Math.abs(span) >= 1 ? (value - start[axis]) / span : 0, value - start[axis]];
}

/** 마디 i(점 i → i+1)가 움직이는 축. 세로 마디는 좌우(x), 가로 마디는 위아래(y)로 움직인다 */
export function segmentAxis(a: Pt, b: Pt): 0 | 1 {
  return Math.abs(a[0] - b[0]) < 0.01 ? 0 : 1;
}

/** 꺾인 선 길에 사용자가 옮긴 마디 자리를 입힌다. 첫·끝 마디(도형에 붙은 마디)는 옮기지 않는다 */
export function applyBends(route: readonly Pt[], bends: readonly (Bend | null)[]): Pt[] {
  const points = route.map(([x, y]): [number, number] => [x, y]);
  const start = route[0];
  const end = route.at(-1);
  if (start === undefined || end === undefined || bends.length !== route.length - 1) return points;
  bends.forEach((bend, index) => {
    const a = points[index];
    const b = points[index + 1];
    if (bend === null || index === 0 || index === route.length - 2 || a === undefined || b === undefined) return;
    const axis = segmentAxis(a, b);
    const value = bendValue(start, end, axis, bend);
    a[axis] = value;
    b[axis] = value;
  });
  return points;
}

/** 꺾인 선에서 끌 수 있는 마디(첫·끝 마디 빼고)의 번호와 가운데 점 */
export function elbowHandles(element: Element): { readonly index: number; readonly at: Pt; readonly axis: 0 | 1 }[] {
  if (connectorOf(element)?.kind !== "elbow") return [];
  const points = absolute(element);
  return points.slice(1, -2).map((a, offset) => {
    const b = points[offset + 2] as Pt;
    return { index: offset + 1, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Pt, axis: segmentAxis(a, b) };
  });
}

/** 곡선 점 [t, n] → 장면 좌표. 기준은 시작 → 끝 */
export function curvePoint(start: Pt, end: Pt, [t, n]: Pt): Pt {
  const ux = end[0] - start[0];
  const uy = end[1] - start[1];
  return [start[0] + t * ux - n * uy, start[1] + t * uy + n * ux];
}

/** 장면 좌표 → 곡선 점 [t, n] */
export function curveRatio(start: Pt, end: Pt, point: Pt): Pt {
  const ux = end[0] - start[0];
  const uy = end[1] - start[1];
  const length = ux * ux + uy * uy || 1;
  const px = point[0] - start[0];
  const py = point[1] - start[1];
  return [(px * ux + py * uy) / length, (-px * uy + py * ux) / length];
}

/** 묶이지 않은 곡선이 처음 휘는 정도 */
const FREE_BEND = 0.15;
/** 곡선 한 구간을 나누는 점 수(엔진이 이 점들을 매끄럽게 잇는다) */
/** 곡선 점 사이 간격(긴 곡선). 엔진 화살표 머리(가장 큰 것 25)가 줄지 않는 길이다 */
export const END_CLEAR = 50;
const SAMPLES = 12;

/** 곡선이 지나는 매듭: 시작, 사용자 점, 끝. 둘 다 묶이지 않고 사용자 점이 없으면 완만하게 휘는 가운데 점을 둔다 */
function curveKnots(start: Pt, startNormal: Pt | null, end: Pt, endNormal: Pt | null, curve: readonly Pt[]): Pt[] {
  const middle = curve.length > 0 ? curve.map((ratio) => curvePoint(start, end, ratio)) : startNormal === null && endNormal === null ? [curvePoint(start, end, [0.5, FREE_BEND])] : [];
  return [start, ...middle, end];
}

/**
 * 곡선이 지나는 점(촘촘히). 매듭을 지나는 3차 곡선으로, 묶인 끝은 변에 수직으로 나가고 들어온다(PPT 곡선 연결선).
 * 점 수는 늘 홀수라 가운데 점이 곡선 가운데다(엔진이 선 글자를 거기에 둔다)
 */
export function curveRoute(start: Pt, startNormal: Pt | null, end: Pt, endNormal: Pt | null, curve: readonly Pt[]): Pt[] {
  return evenPoints(curvePath(start, startNormal, end, endNormal, curve));
}

/** 곡선 위의 점(매듭 사이마다 SAMPLES 개, 고르게) */
export function curvePath(start: Pt, startNormal: Pt | null, end: Pt, endNormal: Pt | null, curve: readonly Pt[]): Pt[] {
  const knots = curveKnots(start, startNormal, end, endNormal, curve);
  const last = knots.length - 1;
  // 묶인 끝의 기울기: 변에 수직, 길이는 이웃 매듭까지 거리
  const endTangent = (index: number): Pt | null => {
    const knot = knots[index] as Pt;
    const normal = index === 0 ? startNormal : index === last ? endNormal : null;
    if (normal === null) return null;
    const reach = Math.max(16, distance(knot, knots[index === 0 ? 1 : last - 1] as Pt));
    return index === 0 ? [normal[0] * reach, normal[1] * reach] : [-normal[0] * reach, -normal[1] * reach];
  };
  const tangents = knots.map((knot, index): Pt => {
    const fixed = endTangent(index);
    if (fixed !== null) return fixed;
    const before = knots[index - 1];
    const after = knots[index + 1];
    if (before === undefined || after === undefined) {
      const [from, to] = before === undefined ? [knot, after ?? knot] : [before, knot];
      return [to[0] - from[0], to[1] - from[1]];
    }
    // 가운데 매듭: 묶인 이웃 끝의 기울기를 반영한다. 자동 곡선의 가운데에 매듭을 두면 모양이 그대로다(3차 곡선을 반으로 나눈 것과 같다)
    const chord: Pt = [after[0] - before[0], after[1] - before[1]];
    const plain: Pt = [chord[0] * 0.5, chord[1] * 0.5];
    const [beforeX, beforeY] = endTangent(index - 1) ?? plain;
    const [afterX, afterY] = endTangent(index + 1) ?? plain;
    return [0.75 * chord[0] - 0.25 * (beforeX + afterX), 0.75 * chord[1] - 0.25 * (beforeY + afterY)];
  });
  const points: Pt[] = [start];
  for (let index = 0; index < knots.length - 1; index += 1) {
    const p0 = knots[index] as Pt;
    const p1 = knots[index + 1] as Pt;
    const m0 = tangents[index] as Pt;
    const m1 = tangents[index + 1] as Pt;
    for (let step = 1; step <= SAMPLES; step += 1) {
      const t = step / SAMPLES;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      points.push([h00 * p0[0] + h10 * m0[0] + h01 * p1[0] + h11 * m1[0], h00 * p0[1] + h10 * m0[1] + h01 * p1[1] + h11 * m1[1]]);
    }
  }
  return points;
}

/**
 * 곡선을 고른 간격으로 다시 찍는다. 엔진은 점을 이어 매끄럽게 그리는데 간격이 들쭉날쭉하면 꺾여 보이고,
 * 화살표 머리를 끝 토막 길이의 절반까지로 줄인다. 앞·뒤 절반을 따로 나눠 가운데 점은 곡선 가운데 그대로다
 */
function evenPoints(points: readonly Pt[]): Pt[] {
  const middle = (points.length - 1) / 2;
  const front = points.slice(0, middle + 1);
  const back = points.slice(middle);
  const lengthOf = (line: readonly Pt[]): number => line.slice(1).reduce((sum, point, index) => sum + distance(line[index] as Pt, point), 0);
  // 절반마다 길이에 맞춰 나눠 앞뒤 간격이 비슷하다
  const stepsOf = (line: readonly Pt[]): number => Math.max(2, Math.min(SAMPLES, Math.floor(lengthOf(line) / END_CLEAR)));
  return [...resample(front, stepsOf(front)), ...resample(back, stepsOf(back)).slice(1)];
}

/** 꺾은선 위를 길이로 steps 등분한 점(양 끝 포함) */
function resample(line: readonly Pt[], steps: number): Pt[] {
  const lengths = [0];
  for (let index = 1; index < line.length; index += 1) lengths.push((lengths[index - 1] as number) + distance(line[index - 1] as Pt, line[index] as Pt));
  const total = lengths.at(-1) as number;
  const result: Pt[] = [line[0] as Pt];
  let segment = 1;
  for (let step = 1; step < steps; step += 1) {
    const target = (total * step) / steps;
    while (segment < line.length - 1 && (lengths[segment] as number) < target) segment += 1;
    const from = line[segment - 1] as Pt;
    const to = line[segment] as Pt;
    const span = (lengths[segment] as number) - (lengths[segment - 1] as number);
    const t = span === 0 ? 0 : (target - (lengths[segment - 1] as number)) / span;
    result.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
  }
  result.push(line.at(-1) as Pt);
  return result;
}

/** 사용자가 끌 곡선 손잡이들의 자리(장면 좌표). 점을 정하지 않았으면 곡선 가운데 하나 */
export function curveHandles(element: Element): Pt[] {
  const data = connectorOf(element);
  if (data?.kind !== "curved") return [];
  const points = absolute(element);
  const start = points[0];
  const end = points.at(-1);
  if (start === undefined || end === undefined) return [];
  if (data.curve.length > 0) return data.curve.map((ratio) => curvePoint(start, end, ratio));
  return [points[Math.floor(points.length / 2)] as Pt];
}

/** 선 끝이 묶인 도형 ID */
export function boundIdOf(element: Element, end: "start" | "end"): string | null {
  if (element.type !== "arrow" && element.type !== "line") return null;
  const binding = (element as ExcalidrawLinearElement)[end === "start" ? "startBinding" : "endBinding"];
  return binding?.elementId ?? null;
}

const absolute = (element: Element): Pt[] => ((element as Element & { points: readonly Pt[] }).points ?? []).map(([px, py]) => [element.x + px, element.y + py]);

export interface ConnectorShape {
  readonly element: Element;
  readonly side: Side | null;
}

/** 선의 새 점(장면 좌표). 묶인 끝은 도형의 변에서, 묶이지 않은 끝은 지금 자리에서 */
export function connectorRoute(arrow: Element, data: ConnectorData, from: Element | null, to: Element | null, gap: number): Pt[] {
  const now = absolute(arrow);
  const freeStart = now[0] ?? [arrow.x, arrow.y];
  const freeEnd = now.at(-1) ?? freeStart;
  const fromBox = from === null ? null : boxOf(from);
  const toBox = to === null ? null : boxOf(to);
  const [startSide, endSide] = data.sides;
  const autoStart = fromBox === null ? null : autoSides(fromBox, freeEnd, toBox)[0];
  const autoEnd = toBox === null ? null : autoSides(toBox, freeStart, fromBox)[0];
  const sideOfStart = startSide ?? (data.kind === "straight" ? null : autoStart);
  const sideOfEnd = endSide ?? (data.kind === "straight" ? null : autoEnd);
  // 다른 끝이 이 도형 안에 있으면(도형 안의 도형) 이 변에 안쪽에서 닿는다
  const holds = (outer: ShapeBox | null, inner: ShapeBox | null, free: Pt): boolean => {
    if (outer === null) return false;
    const [x, y, w, h] = inner === null ? [free[0], free[1], 0, 0] : [inner.x, inner.y, inner.w, inner.h];
    return x >= outer.x && y >= outer.y && x + w <= outer.x + outer.w && y + h <= outer.y + outer.h;
  };
  const endOf = (box: ShapeBox | null, side: Side | null, free: Pt, toward: Pt, inward: boolean): { point: Pt; normal: Pt | null } => {
    if (box === null) return { point: free, normal: null };
    if (side !== null) {
      const normal = inward ? ([-normalOf(side)[0], -normalOf(side)[1]] as Pt) : normalOf(side);
      return { point: add(sidePoint(box, side), normal, gap), normal };
    }
    const edge = boundaryToward(box, toward);
    const [cx, cy] = centerOf(box);
    const length = Math.hypot(edge[0] - cx, edge[1] - cy) || 1;
    return { point: add(edge, [(edge[0] - cx) / length, (edge[1] - cy) / length], gap), normal: null };
  };
  const startTarget = toBox === null ? freeEnd : centerOf(toBox);
  const endTarget = fromBox === null ? freeStart : centerOf(fromBox);
  const start = endOf(fromBox, sideOfStart, freeStart, startTarget, holds(fromBox, toBox, freeEnd));
  const end = endOf(toBox, sideOfEnd, freeEnd, endTarget, holds(toBox, fromBox, freeStart));
  switch (data.kind) {
    case "straight":
      return [start.point, end.point];
    case "elbow":
      return applyBends(elbowRoute(start.point, start.normal ?? freeNormal(start.point, end.point), end.point, end.normal ?? freeNormal(end.point, start.point), Math.max(12, gap * 4)), data.bends);
    case "curved":
      return curveRoute(start.point, start.normal, end.point, end.normal, data.curve);
  }
}

/** 점들을 선 요소의 x·y·points 로 */
export function linearGeometry(points: readonly Pt[]): { x: number; y: number; width: number; height: number; points: [number, number][] } {
  const [first = [0, 0] as Pt] = points;
  const relative = points.map(([px, py]): [number, number] => [px - first[0], py - first[1]]);
  const xs = relative.map(([px]) => px);
  const ys = relative.map(([, py]) => py);
  return { x: first[0], y: first[1], width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), points: relative };
}

/** 선 글자의 가운데(엔진과 같다: 점이 홀수면 가운데 점, 짝수면 가운데 구간의 중점) */
export function labelCenter(points: readonly Pt[]): Pt {
  if (points.length % 2 === 1) return points[Math.floor(points.length / 2)] as Pt;
  const a = points[points.length / 2 - 1] as Pt;
  const b = points[points.length / 2] as Pt;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/** 도형의 연결점(장면 좌표): 네 변의 가운데. 마름모는 꼭짓점이다 */
export function sitesOf(element: Element): { readonly side: Side; readonly at: Pt }[] {
  const box = boxOf(element);
  return SIDES.map((side) => ({ side, at: sidePoint(box, side) }));
}

/**
 * 점이 붙을 도형과 연결점. reach 안의 가장 가까운 연결점이 먼저고, 없으면 점을 품은 가장 작은 도형의 가까운 변이다
 * (도형 안의 도형도 안쪽·바깥쪽을 가린다). shapes 는 묶을 수 있는 도형만 준다
 */
export function pickSite(shapes: readonly Element[], point: Pt, reach: number): { readonly element: Element; readonly side: Side } | null {
  let best: { element: Element; side: Side; distance: number } | null = null;
  for (const element of shapes) {
    for (const site of sitesOf(element)) {
      const away = distance(site.at, point);
      if (away <= reach && (best === null || away < best.distance)) best = { element, side: site.side, distance: away };
    }
  }
  if (best !== null) return { element: best.element, side: best.side };
  const holding = shapes
    .map((element) => ({ element, box: boxOf(element) }))
    .filter(({ box }) => point[0] >= box.x - reach && point[0] <= box.x + box.w + reach && point[1] >= box.y - reach && point[1] <= box.y + box.h + reach)
    .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
  return holding === undefined ? null : { element: holding.element, side: nearestSide(holding.element, point) };
}

/** 점에서 가장 가까운 변 */
export function nearestSide(element: Element, point: Pt): Side {
  const box = boxOf(element);
  const candidates: [Side, number][] = (["top", "right", "bottom", "left"] as const).map((side) => [side, distance(sidePoint(box, side), point)]);
  candidates.sort((a, b) => a[1] - b[1]);
  return (candidates[0] as [Side, number])[0];
}

/** 연결선을 묶인 도형에 맞춰 다시 그린다. 바뀐 요소(선·선 글자·도형의 묶음 목록)만 돌려준다. ids 를 주면 그 선만 다시 그린다 */
export function layoutConnectors(elements: readonly Element[], gap: number, ids?: ReadonlySet<string>): Element[] {
  const byId = new Map(elements.filter((element) => !element.isDeleted).map((element) => [element.id, element]));
  const changed = new Map<string, Element>();
  const bump = (element: Element, patch: Record<string, unknown>): Element => {
    const next = { ...(changed.get(element.id) ?? element), ...patch, version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } as Element;
    changed.set(element.id, next);
    byId.set(element.id, next);
    return next;
  };
  for (const element of elements) {
    const data = connectorOf(element);
    if (data === null || (ids !== undefined && !ids.has(element.id))) continue;
    const fromId = boundIdOf(element, "start");
    const toId = boundIdOf(element, "end");
    const from = fromId === null ? null : (byId.get(fromId) ?? null);
    const to = toId === null ? null : (byId.get(toId) ?? null);
    // 꺾인 선·곡선은 앱이 길을 그린다(엔진의 꺾인 화살표는 쓰지 않는다). 묶이지 않은 직선은 그린 그대로다
    const engineElbow = (element as Element & { elbowed?: boolean }).elbowed === true;
    if (from === null && to === null && data.kind === "straight") continue;
    const route = connectorRoute(element, data, from !== null && isBindable(from) ? from : null, to !== null && isBindable(to) ? to : null, gap);
    const geometry = linearGeometry(route);
    const before = absolute(element);
    const same = before.length === route.length && before.every((point, index) => distance(point, route[index] as Pt) < 0.5);
    const arrow = same && !engineElbow ? element : bump(element, { ...geometry, elbowed: false, fixedSegments: null, startIsSpecial: null, endIsSpecial: null });
    const label = arrow.boundElements?.find((bound) => bound.type === "text");
    const text = label === undefined ? undefined : (byId.get(label.id) as ExcalidrawTextElement | undefined);
    if (text !== undefined) {
      const [cx, cy] = labelCenter(route);
      const x = cx - text.width / 2;
      const y = cy - text.height / 2;
      if (Math.abs(text.x - x) > 0.5 || Math.abs(text.y - y) > 0.5) bump(text, { x, y });
    }
  }
  // 도형의 묶음 목록에 묶인 선을 넣는다(엔진이 도형을 옮길 때 선을 따라오게 한다)
  for (const element of byId.values()) {
    if (!isBindable(element)) continue;
    const arrows = [...byId.values()].filter((candidate) => candidate.type === "arrow" && (boundIdOf(candidate, "start") === element.id || boundIdOf(candidate, "end") === element.id)).map((arrow) => arrow.id);
    const current = element.boundElements ?? [];
    const kept = current.filter((bound) => bound.type !== "arrow" || arrows.includes(bound.id));
    const missing = arrows.filter((id) => !kept.some((bound) => bound.id === id));
    if (missing.length === 0 && kept.length === current.length) continue;
    bump(element, { boundElements: [...kept, ...missing.map((id) => ({ id, type: "arrow" as const }))] });
  }
  return [...changed.values()];
}
