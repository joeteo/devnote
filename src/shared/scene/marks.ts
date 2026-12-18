import { PALETTE } from "./palette.js";

/**
 * AI 가 그림에 표시를 주고받는 형식(설계서 11.4절). 편집기의 표시(scene.json 의 Excalidraw 요소)를 AI 가 쓰기 쉬운 도형 목록으로 옮긴 것이다.
 * 좌표·크기는 원본 그림 px 다. 스타일은 빼면 편집기 기본값을 그림 크기에 맞춰 쓴다.
 * 여기는 형식과 검사만 둔다. 요소로 바꾸기는 renderer(mark-elements), 요소에서 읽기는 mark-views 가 한다.
 */

export type LineStyle = "solid" | "dashed" | "dotted";
export type FillMode = "none" | "translucent" | "solid";
export type TextAlign = "left" | "center" | "right";
export type ArrowHead = "triangle" | "arrow" | "circle";
/** 눈에 보이는 화살표 머리 폭(선 굵기의 배수). 머리 모양 세 가지가 같은 폭으로 보이게 엔진 패치가 맞춘다 */
const HEAD_WIDTH = 3;
/** 이보다 얇은 선(노트에 보이는 px)은 이 굵기의 머리를 단다. 머리가 선에 묻히지 않게 한다 */
const HEAD_MIN_LINE = 1.5;

/** 머리가 선 굵기를 따르게 한다(customData.headRatio). 굵기를 바꿀 때마다 다시 부른다. 이 값이 없는 예전 화살표는 엔진의 고정 크기 그대로다 */
export function withScaledHead(customData: Readonly<Record<string, unknown>> | undefined, strokeWidth: number, scale: number): Record<string, unknown> {
  return { ...(customData ?? {}), headRatio: Math.round((HEAD_WIDTH * Math.max(strokeWidth, HEAD_MIN_LINE * scale) * 1000) / strokeWidth) / 1000 };
}
export type TextVerticalAlign = "top" | "middle" | "bottom";
export type MarkPoint = readonly [number, number];
/** 연결선 종류: 직선 · 꺾인 선 · 곡선 */
export type ConnectorKind = "straight" | "elbow" | "curved";
/** 선 끝이 붙는 도형의 변 */
export type Side = "top" | "right" | "bottom" | "left";
/** 선 끝을 도형에 묶는다. side 를 빼면 앱이 두 도형의 자리로 정한다. at 은 그 변 위의 자리(왼쪽·위 끝에서의 비율, 기본 0.5) */
export interface MarkAnchor {
  readonly id: string;
  readonly side?: Side;
  readonly at?: number;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 표시에 붙이는 이름. 연결선이 도형을 가리킬 때 쓴다 */
interface Named {
  readonly id?: string;
}

/** 도형·선 안 글자 */
interface Labeled {
  readonly label?: string;
  readonly size?: number;
  readonly text_color?: string;
}

export interface ShapeMark extends Box, Named, Labeled {
  readonly type: "rect" | "ellipse" | "diamond";
  readonly color?: string;
  readonly width?: number;
  readonly line?: LineStyle;
  readonly fill?: FillMode;
  readonly fill_color?: string;
  readonly align?: TextAlign;
  readonly valign?: TextVerticalAlign;
  readonly rounded?: boolean;
}

export interface PathMark extends Named, Labeled {
  readonly type: "arrow" | "line";
  /** 지나는 점들(2개 이상). 끝이 도형에 묶였으면 그 끝 점은 앱이 다시 계산한다 */
  readonly points: readonly MarkPoint[];
  readonly start?: MarkAnchor;
  readonly end?: MarkAnchor;
  readonly kind?: ConnectorKind;
  /** 곡선의 가운데 휨(두 끝 거리에 대한 비율, + 는 진행 방향의 오른쪽) */
  readonly bend?: number;
  readonly color?: string;
  readonly width?: number;
  readonly line?: LineStyle;
  readonly both_ends?: boolean;
  readonly head?: ArrowHead;
}

export interface TextMark extends Named {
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
  readonly valign?: TextVerticalAlign;
  readonly rounded?: boolean;
}

export interface CounterMark extends Named {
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

/** 형광펜 기본 불투명도(%) */
export const DEFAULT_HIGHLIGHT_OPACITY = 35;

export interface HighlightMark extends Box, Named {
  readonly type: "highlight";
  readonly color?: string;
  /** 불투명도(%, 10~90). 없으면 DEFAULT_HIGHLIGHT_OPACITY */
  readonly opacity?: number;
}

export interface EffectMark extends Box, Named {
  readonly type: "mosaic" | "blur";
  /** 모자이크 칸 크기·흐림 반지름(px) */
  readonly strength?: number;
}

/** 스포트라이트: 상자 밖의 사진을 옅게 한다 */
export interface SpotlightMark extends Box, Named {
  readonly type: "spotlight";
  /** 바깥을 옅게 하는 정도(%, 10~90). 그림 배율과 상관없다 */
  readonly fade?: number;
}

/** 넣은 그림. 앱은 file(이 PC 의 그림 파일 절대 경로)을 이미지 폴더에 복사해 picture 로 바꾼다 */
export interface PictureMark extends Named {
  readonly type: "picture";
  /** 왼쪽 위 */
  readonly x: number;
  readonly y: number;
  /** 보이는 크기. 둘 다 빼면 그림 크기, 하나만 주면 비율을 지킨다 */
  readonly w?: number;
  readonly h?: number;
  readonly file?: string;
  /** 앱 안에서만: 이미지 폴더에 있는 그림 ID 와 그 픽셀 크기 */
  readonly picture?: string;
  readonly natural?: readonly [number, number];
  /** 그림 픽셀 기준 [x, y, w, h]. null 이면 자르지 않는다 */
  readonly crop?: readonly [number, number, number, number] | null;
}

export type Mark = ShapeMark | PathMark | TextMark | CounterMark | HighlightMark | EffectMark | SpotlightMark | PictureMark;
export type MarkType = Mark["type"];
export const MARK_TYPES: readonly MarkType[] = ["rect", "ellipse", "diamond", "arrow", "line", "text", "counter", "highlight", "mosaic", "blur", "spotlight", "picture"];

/** 그림 파일로 받는 형식 */
export const PICTURE_FILE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "bmp"] as const;
/** 그림 파일 크기 상한(바이트) */
export const PICTURE_FILE_MAX_BYTES = 20 * 1024 * 1024;

/** 앞뒤 순서 바꾸기. to 는 맨 앞·한 칸 앞·한 칸 뒤·맨 뒤, above·below 는 그 표시 바로 앞·뒤 */
export type OrderMove = "front" | "forward" | "backward" | "back";
export interface MarkOrder {
  readonly target: MarkTarget;
  readonly to?: OrderMove;
  readonly above?: MarkTarget;
  readonly below?: MarkTarget;
}
const ORDER_MOVES: readonly OrderMove[] = ["front", "forward", "backward", "back"];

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
  /** add 다음에 차례로 적용한다 */
  readonly order: readonly MarkOrder[];
  /** 빈 캔버스 배경색(#rrggbb). undefined 면 그대로 */
  readonly background: string | undefined;
}

export const NO_EDITS: MarkEdits = { clear: false, remove: [], update: [], add: [], crop: undefined, order: [], background: undefined };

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

const COMMON_KEYS = ["type", "id", "color"];
const SHAPE_KEYS = [...COMMON_KEYS, "x", "y", "w", "h", "width", "line", "fill", "fill_color", "label", "size", "text_color", "align", "valign"];
const PATH_KEYS = [...COMMON_KEYS, "from", "to", "points", "kind", "bend", "width", "line", "label", "size", "text_color"];
const KEYS: Readonly<Record<MarkType, readonly string[]>> = {
  rect: [...SHAPE_KEYS, "rounded"],
  ellipse: SHAPE_KEYS,
  diamond: [...SHAPE_KEYS, "rounded"],
  arrow: [...PATH_KEYS, "both_ends", "head"],
  line: PATH_KEYS,
  text: [...COMMON_KEYS, "x", "y", "w", "h", "text", "size", "background", "border", "align", "valign", "rounded"],
  counter: [...COMMON_KEYS, "x", "y", "number", "size", "text_color"],
  highlight: [...COMMON_KEYS, "x", "y", "w", "h", "opacity"],
  mosaic: ["type", "id", "x", "y", "w", "h", "strength"],
  blur: ["type", "id", "x", "y", "w", "h", "strength"],
  spotlight: ["type", "id", "x", "y", "w", "h", "fade"],
  picture: ["type", "id", "x", "y", "w", "h", "file", "crop"],
};

/** 표시 이름(id)에 쓸 수 있는 글자 */
export const MARK_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;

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
const VALIGNS: readonly TextVerticalAlign[] = ["top", "middle", "bottom"];
const KINDS: readonly ConnectorKind[] = ["straight", "elbow", "curved"];
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const FILL_MODES: readonly FillMode[] = ["none", "translucent", "solid"];
const ALIGNS: readonly TextAlign[] = ["left", "center", "right"];
const HEADS: readonly ArrowHead[] = ["triangle", "arrow", "circle"];

/** 선 끝 하나: [x, y], 표시 이름, {"id": 이름, "side": 변, "at": 변 위 자리} */
function endOf(value: unknown, path: string, problems: MarkProblems): MarkPoint | MarkAnchor | undefined {
  if (Array.isArray(value) && value.length === 2 && isNumber(value[0]) && isNumber(value[1])) return [value[0], value[1]];
  if (typeof value === "string") {
    if (MARK_ID_PATTERN.test(value.trim())) return { id: value.trim() };
    problems.add(path, "must be [x, y] or the id of a shape");
    return undefined;
  }
  if (isObject(value) && typeof value["id"] === "string" && MARK_ID_PATTERN.test(value["id"])) {
    const extra = Object.keys(value).filter((key) => key !== "id" && key !== "side" && key !== "at");
    if (extra.length > 0) problems.add(path, `takes only id, side and at, not ${extra.join(", ")}`);
    const side = value["side"];
    const at = value["at"];
    if (side === undefined) {
      if (at !== undefined) problems.add(`${path}.at`, "needs side");
      return { id: value["id"] };
    }
    if (!(typeof side === "string" && (SIDES as readonly string[]).includes(side))) {
      problems.add(`${path}.side`, `must be one of ${SIDES.join(", ")}`);
      return undefined;
    }
    if (at === undefined) return { id: value["id"], side: side as Side };
    if (isNumber(at) && at >= 0 && at <= 1) return { id: value["id"], side: side as Side, at };
    problems.add(`${path}.at`, "must be a number from 0 to 1");
    return undefined;
  }
  problems.add(path, "must be [x, y], the id of a shape, or {\"id\": ..., \"side\": ...}");
  return undefined;
}

const isAnchor = (end: MarkPoint | MarkAnchor): end is MarkAnchor => !Array.isArray(end);

/** 선의 점과 묶인 끝. 묶인 끝의 점은 자리만 잡아 두고 그릴 때 다시 계산한다 */
function pathOf(reader: Reader, value: Json, path: string, problems: MarkProblems): { points: MarkPoint[]; start?: MarkAnchor; end?: MarkAnchor } | undefined {
  if (value["points"] !== undefined) {
    if (value["from"] !== undefined || value["to"] !== undefined) {
      problems.add(path, "give either points or from and to, not both");
      return undefined;
    }
    const raw = value["points"];
    if (!Array.isArray(raw) || raw.length < 2) {
      problems.add(`${path}.points`, "must be a list of at least two [x, y] points");
      return undefined;
    }
    const points = raw.map((point, index) => reader.point(`points[${index}]`, point));
    return points.every((point): point is MarkPoint => point !== undefined) ? { points } : undefined;
  }
  if (value["from"] === undefined || value["to"] === undefined) {
    problems.add(path, "give from and to, or points");
    return undefined;
  }
  const from = endOf(value["from"], `${path}.from`, problems);
  const to = endOf(value["to"], `${path}.to`, problems);
  if (from === undefined || to === undefined) return undefined;
  return {
    points: [isAnchor(from) ? [0, 0] : from, isAnchor(to) ? [0, 0] : to],
    ...(isAnchor(from) ? { start: from } : {}),
    ...(isAnchor(to) ? { end: to } : {}),
  };
}

function idOf(value: Json, path: string, problems: MarkProblems): string | undefined {
  const id = value["id"];
  if (id === undefined) return undefined;
  if (typeof id === "string" && MARK_ID_PATTERN.test(id)) return id;
  problems.add(`${path}.id`, "must be 1-64 letters, digits, _ . : or -");
  return undefined;
}

/** 표시 하나를 읽는다. 틀린 곳은 problems 에 모으고 undefined */
export function readMark(value: unknown, path: string, problems: MarkProblems, options: { readonly internal?: boolean } = {}): Mark | undefined {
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
  // 앱 안에서 고칠 때만 이미 넣은 그림(picture)을 받는다
  const internalKeys = options.internal === true && markType === "picture" ? ["picture"] : [];
  const unknown = Object.keys(value).filter((key) => !KEYS[markType].includes(key) && !internalKeys.includes(key));
  if (unknown.length > 0) problems.add(path, `${markType} doesn't take ${unknown.join(", ")} (it takes ${KEYS[markType].join(", ")})`);
  const before = problems.items.length;
  const reader = new Reader(value, path, problems);
  const id = idOf(value, path, problems);
  const labeled = () => ({
    label: reader.text("label", false),
    size: reader.number("size", { positive: true }),
    text_color: reader.color("text_color") ?? undefined,
  });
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
    case "ellipse":
    case "diamond": {
      const area = box();
      const style = {
        color: reader.color("color") ?? undefined,
        width: reader.number("width", { positive: true }),
        line: reader.oneOf("line", LINE_STYLES),
        fill: reader.oneOf("fill", FILL_MODES),
        fill_color: reader.color("fill_color") ?? undefined,
        ...labeled(),
        align: reader.oneOf("align", ALIGNS),
        valign: reader.oneOf("valign", VALIGNS),
        rounded: reader.boolean("rounded"),
      };
      if (area !== undefined) mark = compact<ShapeMark>({ type: markType, id, ...area, ...style });
      break;
    }
    case "arrow":
    case "line": {
      const shape = pathOf(reader, value, path, problems);
      const kind = reader.oneOf("kind", KINDS);
      const bend = reader.number("bend");
      if (bend !== undefined && kind !== "curved") problems.add(`${path}.bend`, "only works with \"kind\": \"curved\"");
      if (shape !== undefined && kind === "elbow" && shape.points.length > 2) problems.add(`${path}.points`, "an elbow line is routed by the app; give from and to");
      const style = {
        kind,
        bend,
        color: reader.color("color") ?? undefined,
        width: reader.number("width", { positive: true }),
        line: reader.oneOf("line", LINE_STYLES),
        ...labeled(),
        ...(markType === "arrow" ? { both_ends: reader.boolean("both_ends"), head: reader.oneOf("head", HEADS) } : {}),
      };
      if (shape !== undefined) mark = compact<PathMark>({ type: markType, id, ...shape, ...style });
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
        valign: reader.oneOf("valign", VALIGNS),
        rounded: reader.boolean("rounded"),
      };
      if (x !== undefined && y !== undefined && text !== undefined) mark = compact<TextMark>({ type: "text", id, x, y, text, ...rest });
      break;
    }
    case "counter": {
      const x = reader.number("x", { required: true });
      const y = reader.number("y", { required: true });
      const number = reader.number("number", { positive: true });
      if (number !== undefined && !Number.isInteger(number)) problems.add(`${path}.number`, "must be a whole number");
      const rest = { number, size: reader.number("size", { positive: true }), color: reader.color("color") ?? undefined, text_color: reader.color("text_color") ?? undefined };
      if (x !== undefined && y !== undefined) mark = compact<CounterMark>({ type: "counter", id, x, y, ...rest });
      break;
    }
    case "highlight": {
      const area = box();
      const color = reader.color("color", { highlight: true }) ?? undefined;
      const opacity = reader.number("opacity");
      const fits = opacity === undefined || (opacity >= 10 && opacity <= 90);
      if (!fits) problems.add(`${path}.opacity`, "must be from 10 to 90");
      if (area !== undefined) mark = compact<HighlightMark>({ type: "highlight", id, ...area, color, opacity: fits ? opacity : undefined });
      break;
    }
    case "mosaic":
    case "blur": {
      const area = box();
      const strength = reader.number("strength", { positive: true });
      if (area !== undefined) mark = compact<EffectMark>({ type: markType, id, ...area, strength });
      break;
    }
    case "spotlight": {
      const area = box();
      const fade = reader.number("fade");
      const fits = fade === undefined || (fade >= 10 && fade <= 90);
      if (!fits) problems.add(`${path}.fade`, "must be from 10 to 90");
      if (area !== undefined) mark = compact<SpotlightMark>({ type: "spotlight", id, ...area, fade: fits ? fade : undefined });
      break;
    }
    case "picture": {
      const x = reader.number("x", { required: true });
      const y = reader.number("y", { required: true });
      const w = reader.number("w", { positive: true });
      const h = reader.number("h", { positive: true });
      // 앱 안에서 고칠 때는 이미 넣은 그림(picture)을 쓴다. AI 는 file 만 준다
      const internal = options.internal === true && typeof value["picture"] === "string" && value["file"] === undefined ? { picture: value["picture"] } : null;
      const file = internal === null ? pictureFileOf(value["file"], `${path}.file`, problems) : undefined;
      const crop = cropOf(value["crop"], `${path}.crop`, problems);
      if (x !== undefined && y !== undefined) mark = compact<PictureMark>({ type: "picture", id, x, y, w, h, file, ...(internal ?? {}), crop });
      break;
    }
  }
  return problems.items.length > before ? undefined : mark;
}

/** 그림 파일 경로: 절대 경로이고 받는 형식이어야 한다(있는지는 읽는 쪽이 본다) */
function pictureFileOf(value: unknown, path: string, problems: MarkProblems): string | undefined {
  if (typeof value !== "string" || value.trim() === "") {
    problems.add(path, "missing (the absolute path of a picture file on this computer)");
    return undefined;
  }
  const file = value.trim();
  if (!/^([A-Za-z]:[\\/]|\/|\\\\)/.test(file)) {
    problems.add(path, "must be an absolute path");
    return undefined;
  }
  const extension = file.split(".").pop()?.toLowerCase() ?? "";
  if (!(PICTURE_FILE_EXTENSIONS as readonly string[]).includes(extension)) {
    problems.add(path, `must be a ${PICTURE_FILE_EXTENSIONS.join(", ")} file`);
    return undefined;
  }
  return file;
}

/** 그림 자르기 [x, y, w, h](그림 픽셀). null 은 자르지 않음 */
function cropOf(value: unknown, path: string, problems: MarkProblems): readonly [number, number, number, number] | null | undefined {
  if (value === undefined || value === null) return value;
  if (Array.isArray(value) && value.length === 4 && value.every(isNumber) && (value[2] as number) > 0 && (value[3] as number) > 0 && (value[0] as number) >= 0 && (value[1] as number) >= 0) return value as unknown as readonly [number, number, number, number];
  problems.add(path, "must be [x, y, w, h] in the picture's own pixels (w and h greater than 0), or null");
  return undefined;
}

/** 고치기가 읽을 그림 파일 경로(더하기·고치기의 file) */
export function pictureFilesOf(edits: MarkEdits): string[] {
  const added = edits.add.flatMap((mark) => (mark.type === "picture" && mark.file !== undefined ? [mark.file] : []));
  const updated = edits.update.flatMap((patch) => (typeof patch["file"] === "string" ? [patch["file"]] : []));
  return [...new Set([...added, ...updated])];
}

/** 순서 바꾸기 목록을 읽는다 */
export function readOrder(value: unknown, path: string, problems: MarkProblems): MarkOrder[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    problems.add(path, "must be a list");
    return [];
  }
  return value.flatMap((item, index): MarkOrder[] => {
    const at = `${path}[${index}]`;
    if (!isObject(item)) {
      problems.add(at, 'must be an object like {"target": "…", "to": "front"}');
      return [];
    }
    const target = readTarget(item["target"], `${at}.target`, problems);
    const given = ["to", "above", "below"].filter((key) => item[key] !== undefined);
    if (given.length !== 1) {
      problems.add(at, "give exactly one of to, above, below");
      return [];
    }
    if (target === undefined) return [];
    if (item["to"] !== undefined) {
      if (!(typeof item["to"] === "string" && (ORDER_MOVES as readonly string[]).includes(item["to"]))) {
        problems.add(`${at}.to`, `must be one of ${ORDER_MOVES.join(", ")}`);
        return [];
      }
      return [{ target, to: item["to"] as OrderMove }];
    }
    const key = item["above"] !== undefined ? "above" : "below";
    const other = readTarget(item[key], `${at}.${key}`, problems);
    return other === undefined ? [] : [{ target, [key]: other }];
  });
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
