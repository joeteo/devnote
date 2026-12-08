import { PALETTE } from "./palette.js";

/**
 * AI 가 그림에 표시를 주고받는 형식(설계서 11.4절). 편집기의 표시(scene.json 의 Excalidraw 요소)를 AI 가 쓰기 쉬운 도형 목록으로 옮긴 것이다.
 * 좌표·크기는 원본 그림 px 다. 스타일은 빼면 편집기 기본값을 그림 크기에 맞춰 쓴다.
 * 여기는 형식과 검사만 둔다. 요소로 바꾸기는 renderer(mark-elements), 요소에서 읽기는 mark-views 가 한다.
 */

export type LineStyle = "solid" | "dashed" | "dotted";
export type FillMode = "none" | "translucent" | "solid";
export type TextAlign = "left" | "center" | "right";
export type ArrowHead = "triangle" | "arrow";
export type MarkPoint = readonly [number, number];

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ShapeMark extends Box {
  readonly type: "rect" | "ellipse";
  readonly color?: string;
  readonly width?: number;
  readonly line?: LineStyle;
  readonly fill?: FillMode;
  readonly fill_color?: string;
}

export interface PathMark {
  readonly type: "arrow" | "line";
  /** 지나는 점들(2개 이상). from·to 로 주면 두 점이다 */
  readonly points: readonly MarkPoint[];
  readonly color?: string;
  readonly width?: number;
  readonly line?: LineStyle;
  readonly both_ends?: boolean;
  readonly head?: ArrowHead;
}

export interface TextMark {
  readonly type: "text";
  readonly x: number;
  readonly y: number;
  readonly text: string;
  /** 상자 폭·높이. 폭을 빼면 글에 맞추고, 높이는 글이 들어가게 늘린다 */
  readonly w?: number;
  readonly h?: number;
  readonly size?: number;
  readonly color?: string;
  readonly background?: string | null;
  readonly border?: string | null;
  readonly align?: TextAlign;
}

export interface CounterMark {
  readonly type: "counter";
  /** 동그라미 가운데 */
  readonly x: number;
  readonly y: number;
  /** 빼면 그림에 있는 가장 큰 번호 + 1 */
  readonly number?: number;
  /** 동그라미 반지름 */
  readonly size?: number;
  readonly color?: string;
  readonly text_color?: string;
}

export interface HighlightMark extends Box {
  readonly type: "highlight";
  readonly color?: string;
}

export interface EffectMark extends Box {
  readonly type: "mosaic" | "blur";
  /** 모자이크 칸 크기·흐림 반지름(px) */
  readonly strength?: number;
}

export type Mark = ShapeMark | PathMark | TextMark | CounterMark | HighlightMark | EffectMark;
export type MarkType = Mark["type"];
export const MARK_TYPES: readonly MarkType[] = ["rect", "ellipse", "arrow", "line", "text", "counter", "highlight", "mosaic", "blur"];

/** 이미 있는 표시를 가리키는 값: 표시 ID 나 그림에 찍힌 번호 */
export type MarkTarget = string | number;

/** 고칠 값. 준 칸만 바꾼다. x·y 만 주면 모양 그대로 옮긴다 */
export type MarkPatch = Readonly<Record<string, unknown>> & { readonly target: MarkTarget };

export interface MarkRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface MarkEdits {
  /** 있던 표시를 모두 지우고 시작한다 */
  readonly clear: boolean;
  readonly remove: readonly MarkTarget[];
  readonly update: readonly MarkPatch[];
  readonly add: readonly Mark[];
  /** undefined 면 그대로, null 이면 자르기를 없앤다 */
  readonly crop: MarkRect | null | undefined;
}

export const NO_EDITS: MarkEdits = { clear: false, remove: [], update: [], add: [], crop: undefined };

/** 형광펜 색 이름(편집기 형광펜 칸과 같다) */
export const HIGHLIGHT_COLOR_NAMES: Readonly<Record<string, string>> = {
  yellow: "#ffe600",
  lime: "#94d82d",
  mint: "#63e6be",
  sky: "#22b8cf",
  lavender: "#b197fc",
  pink: "#f06595",
  coral: "#ff8787",
  orange: "#ffa94d",
};

const PALETTE_NAMES = new Map(PALETTE.map((color) => [color.id.toLowerCase(), color.hex]));
const HEX = /^#[0-9a-f]{6}$/;

/** 색 이름(팔레트·형광펜)이나 #rrggbb 를 #rrggbb 로. 모르면 null */
export function colorOf(value: string, highlight = false): string | null {
  const key = value.trim().toLowerCase().replace(/[\s_-]/g, "");
  if (HEX.test(key)) return key;
  if (/^#[0-9a-f]{3}$/.test(key)) return `#${[...key.slice(1)].map((digit) => digit + digit).join("")}`;
  if (highlight) return HIGHLIGHT_COLOR_NAMES[key] ?? PALETTE_NAMES.get(key) ?? null;
  return PALETTE_NAMES.get(key) ?? HIGHLIGHT_COLOR_NAMES[key] ?? null;
}

export const COLOR_NAMES_NOTE = `Colors are #rrggbb or a name: ${PALETTE.map((color) => color.id).join(", ")}. Highlight also takes ${Object.keys(HIGHLIGHT_COLOR_NAMES).join(", ")}.`;

type Json = Readonly<Record<string, unknown>>;

/** 검사에 걸린 곳. 모두 모아 한 번에 돌려준다 */
export class MarkProblems {
  readonly items: string[] = [];
  add(path: string, detail: string): void {
    this.items.push(`${path}: ${detail}`);
  }
}

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const COMMON_KEYS = ["type", "color"];
const KEYS: Readonly<Record<MarkType, readonly string[]>> = {
  rect: [...COMMON_KEYS, "x", "y", "w", "h", "width", "line", "fill", "fill_color"],
  ellipse: [...COMMON_KEYS, "x", "y", "w", "h", "width", "line", "fill", "fill_color"],
  arrow: [...COMMON_KEYS, "from", "to", "points", "width", "line", "both_ends", "head"],
  line: [...COMMON_KEYS, "from", "to", "points", "width", "line"],
  text: [...COMMON_KEYS, "x", "y", "w", "h", "text", "size", "background", "border", "align"],
  counter: [...COMMON_KEYS, "x", "y", "number", "size", "text_color"],
  highlight: [...COMMON_KEYS, "x", "y", "w", "h"],
  mosaic: ["type", "x", "y", "w", "h", "strength"],
  blur: ["type", "x", "y", "w", "h", "strength"],
};

/** 종류마다 받는 칸(도구 설명에 쓴다) */
export function markKeysOf(type: MarkType): readonly string[] {
  return KEYS[type];
}

class Reader {
  constructor(
    private readonly value: Json,
    private readonly path: string,
    private readonly problems: MarkProblems,
  ) {}

  number(key: string, options: { readonly positive?: boolean; readonly required?: boolean } = {}): number | undefined {
    const value = this.value[key];
    if (value === undefined) {
      if (options.required === true) this.problems.add(`${this.path}.${key}`, "missing (a number)");
      return undefined;
    }
    if (!isNumber(value) || (options.positive === true && value <= 0)) {
      this.problems.add(`${this.path}.${key}`, options.positive === true ? "must be a number greater than 0" : "must be a number");
      return undefined;
    }
    return value;
  }

  color(key: string, options: { readonly nullable?: boolean; readonly highlight?: boolean } = {}): string | null | undefined {
    const value = this.value[key];
    if (value === undefined) return undefined;
    if (value === null && options.nullable === true) return null;
    const color = typeof value === "string" ? colorOf(value, options.highlight) : null;
    if (color === null) this.problems.add(`${this.path}.${key}`, `unknown color ${JSON.stringify(value)}. ${COLOR_NAMES_NOTE}`);
    return color ?? undefined;
  }

  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined {
    const value = this.value[key];
    if (value === undefined) return undefined;
    if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
    this.problems.add(`${this.path}.${key}`, `must be one of ${allowed.join(", ")}`);
    return undefined;
  }

  boolean(key: string): boolean | undefined {
    const value = this.value[key];
    if (value === undefined) return undefined;
    if (typeof value === "boolean") return value;
    this.problems.add(`${this.path}.${key}`, "must be true or false");
    return undefined;
  }

  point(key: string, value: unknown = this.value[key]): MarkPoint | undefined {
    if (Array.isArray(value) && value.length === 2 && isNumber(value[0]) && isNumber(value[1])) return [value[0], value[1]];
    this.problems.add(`${this.path}.${key}`, "must be [x, y]");
    return undefined;
  }

  text(key: string, required: boolean): string | undefined {
    const value = this.value[key];
    if (value === undefined && !required) return undefined;
    if (typeof value === "string" && value.trim() !== "") return value;
    this.problems.add(`${this.path}.${key}`, "must be non-empty text");
    return undefined;
  }
}

/** undefined 칸을 빼고 담는다(저장·비교 때 칸이 흔들리지 않게) */
function compact<T extends Mark>(value: object): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

const LINE_STYLES: readonly LineStyle[] = ["solid", "dashed", "dotted"];
const FILL_MODES: readonly FillMode[] = ["none", "translucent", "solid"];
const ALIGNS: readonly TextAlign[] = ["left", "center", "right"];
const HEADS: readonly ArrowHead[] = ["triangle", "arrow"];

function pointsOf(reader: Reader, value: Json, path: string, problems: MarkProblems): MarkPoint[] | undefined {
  if (value["points"] !== undefined) {
    const raw = value["points"];
    if (!Array.isArray(raw) || raw.length < 2) {
      problems.add(`${path}.points`, "must be a list of at least two [x, y] points");
      return undefined;
    }
    const points = raw.map((point, index) => reader.point(`points[${index}]`, point));
    return points.every((point): point is MarkPoint => point !== undefined) ? points : undefined;
  }
  if (value["from"] === undefined || value["to"] === undefined) {
    problems.add(path, "give from and to ([x, y]), or points");
    return undefined;
  }
  const from = reader.point("from");
  const to = reader.point("to");
  return from === undefined || to === undefined ? undefined : [from, to];
}

/** 표시 하나를 읽는다. 틀린 곳은 problems 에 모으고 undefined */
export function readMark(value: unknown, path: string, problems: MarkProblems): Mark | undefined {
  if (!isObject(value)) {
    problems.add(path, "must be an object like {\"type\": \"rect\", ...}");
    return undefined;
  }
  const type = value["type"];
  if (typeof type !== "string" || !(MARK_TYPES as readonly string[]).includes(type)) {
    problems.add(`${path}.type`, `must be one of ${MARK_TYPES.join(", ")}`);
    return undefined;
  }
  const markType = type as MarkType;
  const unknown = Object.keys(value).filter((key) => !KEYS[markType].includes(key));
  if (unknown.length > 0) problems.add(path, `${markType} doesn't take ${unknown.join(", ")} (it takes ${KEYS[markType].join(", ")})`);
  const before = problems.items.length;
  const reader = new Reader(value, path, problems);
  const box = (): Box | undefined => {
    const x = reader.number("x", { required: true });
    const y = reader.number("y", { required: true });
    const w = reader.number("w", { required: true, positive: true });
    const h = reader.number("h", { required: true, positive: true });
    return x === undefined || y === undefined || w === undefined || h === undefined ? undefined : { x, y, w, h };
  };
  let mark: Mark | undefined;
  switch (markType) {
    case "rect":
    case "ellipse": {
      const area = box();
      const style = {
        color: reader.color("color") ?? undefined,
        width: reader.number("width", { positive: true }),
        line: reader.oneOf("line", LINE_STYLES),
        fill: reader.oneOf("fill", FILL_MODES),
        fill_color: reader.color("fill_color") ?? undefined,
      };
      if (area !== undefined) mark = compact<ShapeMark>({ type: markType, ...area, ...style });
      break;
    }
    case "arrow":
    case "line": {
      const points = pointsOf(reader, value, path, problems);
      const style = {
        color: reader.color("color") ?? undefined,
        width: reader.number("width", { positive: true }),
        line: reader.oneOf("line", LINE_STYLES),
        ...(markType === "arrow" ? { both_ends: reader.boolean("both_ends"), head: reader.oneOf("head", HEADS) } : {}),
      };
      if (points !== undefined) mark = compact<PathMark>({ type: markType, points, ...style });
      break;
    }
    case "text": {
      const x = reader.number("x", { required: true });
      const y = reader.number("y", { required: true });
      const text = reader.text("text", true);
      const rest = {
        w: reader.number("w", { positive: true }),
        h: reader.number("h", { positive: true }),
        size: reader.number("size", { positive: true }),
        color: reader.color("color") ?? undefined,
        background: reader.color("background", { nullable: true }),
        border: reader.color("border", { nullable: true }),
        align: reader.oneOf("align", ALIGNS),
      };
      if (x !== undefined && y !== undefined && text !== undefined) mark = compact<TextMark>({ type: "text", x, y, text, ...rest });
      break;
    }
    case "counter": {
      const x = reader.number("x", { required: true });
      const y = reader.number("y", { required: true });
      const number = reader.number("number", { positive: true });
      if (number !== undefined && !Number.isInteger(number)) problems.add(`${path}.number`, "must be a whole number");
      const rest = { number, size: reader.number("size", { positive: true }), color: reader.color("color") ?? undefined, text_color: reader.color("text_color") ?? undefined };
      if (x !== undefined && y !== undefined) mark = compact<CounterMark>({ type: "counter", x, y, ...rest });
      break;
    }
    case "highlight": {
      const area = box();
      const color = reader.color("color", { highlight: true }) ?? undefined;
      if (area !== undefined) mark = compact<HighlightMark>({ type: "highlight", ...area, color });
      break;
    }
    case "mosaic":
    case "blur": {
      const area = box();
      const strength = reader.number("strength", { positive: true });
      if (area !== undefined) mark = compact<EffectMark>({ type: markType, ...area, strength });
      break;
    }
  }
  return problems.items.length > before ? undefined : mark;
}

/** 표시 목록을 읽는다 */
export function readMarks(value: unknown, path: string, problems: MarkProblems): Mark[] {
  if (!Array.isArray(value)) {
    problems.add(path, "must be a list of marks");
    return [];
  }
  return value.flatMap((item, index) => readMark(item, `${path}[${index}]`, problems) ?? []);
}

export function readTarget(value: unknown, path: string, problems: MarkProblems): MarkTarget | undefined {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (isNumber(value) && Number.isInteger(value) && value > 0) return value;
  problems.add(path, "must be a mark ID (from read_image_marks) or the number shown on a counter");
  return undefined;
}

/** 고칠 값. 어떤 칸이 맞는지는 대상의 종류를 알아야 하므로 요소에 입힐 때 본다 */
export function readPatch(value: unknown, path: string, problems: MarkProblems): MarkPatch | undefined {
  if (!isObject(value)) {
    problems.add(path, "must be an object like {\"target\": \"…\", \"color\": \"blue\"}");
    return undefined;
  }
  const target = readTarget(value["target"], `${path}.target`, problems);
  if (target === undefined) return undefined;
  if (Object.keys(value).length === 1) {
    problems.add(path, "has nothing to change");
    return undefined;
  }
  return { ...value, target };
}

/** "x,y,w,h" 나 [x,y,w,h] 를 자르기 범위로. null 은 자르기 없음 */
export function readCrop(value: unknown, path: string, problems: MarkProblems): MarkRect | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const parts: unknown = typeof value === "string" ? value.split(",").map((part) => Number(part.trim())) : value;
  const numbers = Array.isArray(parts) && parts.length === 4 && parts.every(isNumber) ? (parts as [number, number, number, number]) : null;
  if (numbers !== null && numbers[2] > 0 && numbers[3] > 0) {
    const [x, y, w, h] = numbers;
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }
  problems.add(path, "must be [x, y, w, h] with w and h greater than 0");
  return undefined;
}
