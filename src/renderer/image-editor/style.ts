import { PALETTE_ROWS } from "@shared/scene/index.js";
import type { ConnectorKind } from "@shared/scene/marks.js";
export type { ConnectorKind } from "@shared/scene/marks.js";

/**
 * 이미지 편집의 "지금 스타일"(설계서 5.3). 그리기 도구가 모두 같은 색·굵기를 쓰고, 형광펜만 따로 기억한다.
 * 고른 개체가 있으면 그 개체에 적용하고, 다음에 그릴 것도 이 스타일로 그린다.
 */

export type FillMode = "none" | "translucent" | "solid";
export type LineStyle = "solid" | "dashed" | "dotted";
export type ArrowEnds = "end" | "both";
/** 텍스트 상자 안 글 정렬 */
export type TextAlign = "left" | "center" | "right";
/** 텍스트 상자 안 글 세로 맞춤 */
export type TextVerticalAlign = "top" | "middle" | "bottom";
/** 화살표 머리: 열린 화살표 · 꽉 찬 삼각형(더 크고 묵직하다) */
export type ArrowHead = "arrow" | "triangle" | "circle";

export interface EditorStyle {
  /** 선 색 · 글자 색 · 번호 색 */
  readonly color: string;
  /** 도형·선 안 글자 색. 선 색과 같은 글자는 선 색을 바꾸면 따라간다 */
  readonly labelColor: string;
  readonly fill: FillMode;
  readonly fillColor: string;
  /** 굵기 단계 0~7. 도구마다 따로 기억한다(사각형·동그라미 / 화살표 / 선 / 펜) */
  readonly width: number;
  readonly arrowWidth: number;
  readonly lineWidth: number;
  readonly penWidth: number;
  readonly lineStyle: LineStyle;
  readonly arrowEnds: ArrowEnds;
  readonly arrowHead: ArrowHead;
  /** 연결선 종류. 화살표·선이 따로 기억한다 */
  readonly arrowKind: ConnectorKind;
  readonly lineKind: ConnectorKind;
  /** 사각형·마름모 모서리 */
  readonly rounded: boolean;
  /** 글자 크기(px, 노트에 보이는 크기). 노트 폭보다 넓은 그림에서는 비례해 커진다 */
  readonly textSize: number;
  /** 텍스트 상자 배경·테두리. null 이면 없음 */
  readonly textBackground: string | null;
  readonly textBorder: string | null;
  readonly textAlign: TextAlign;
  readonly textVerticalAlign: TextVerticalAlign;
  /** 번호 크기 단계 0~4 */
  readonly counterSize: number;
  /** 번호 숫자 색 · 동그라미 색 · 테두리(null 이면 없음) */
  readonly counterText: string;
  readonly counterFill: string;
  readonly counterBorder: string | null;
  readonly highlightColor: string;
  readonly highlightWidth: number;
  /** 형광펜 투명도 단계 0~4(오른쪽일수록 투명하다) */
  readonly highlightOpacity: number;
  /** 펜 손떨림 보정. 기본은 끔 */
  readonly smoothPen: boolean;
  /** 모자이크·블러 세기 단계 0~4 */
  readonly effect: number;
  /** 스포트라이트 바깥을 옅게 하는 단계 0~4 */
  readonly spotlight: number;
  /** 최근 쓴 색(앞이 최근) */
  readonly recentColors: readonly string[];
}

const [TOP_ROW = []] = PALETTE_ROWS;
export const RED = TOP_ROW[0]?.hex ?? "#f03e3e";

export type HighlightColorId = "yellow" | "lime" | "mint" | "sky" | "lavender" | "pink" | "coral" | "orange";

/** 형광펜 색 8가지(다른 색은 고르지 않는다). 반투명으로 칠해도 잘 보이는 부드러운 형광 계열. 이름은 imageEditorText().highlightColorName */
export const HIGHLIGHT_COLORS: readonly { readonly id: HighlightColorId; readonly hex: string }[] = [
  { id: "yellow", hex: "#ffe600" },
  { id: "lime", hex: "#94d82d" },
  { id: "mint", hex: "#63e6be" },
  { id: "sky", hex: "#22b8cf" },
  { id: "lavender", hex: "#b197fc" },
  { id: "pink", hex: "#f06595" },
  { id: "coral", hex: "#ff8787" },
  { id: "orange", hex: "#ffa94d" },
];

export const DEFAULT_STYLE: EditorStyle = {
  color: RED,
  labelColor: RED,
  fill: "none",
  fillColor: RED,
  width: 3,
  arrowWidth: 3,
  lineWidth: 3,
  penWidth: 3,
  lineStyle: "solid",
  arrowEnds: "end",
  arrowHead: "triangle",
  arrowKind: "straight",
  lineKind: "straight",
  rounded: false,
  textSize: 18,
  textBackground: null,
  textBorder: null,
  textAlign: "center",
  textVerticalAlign: "middle",
  counterSize: 1,
  counterText: "#ffffff",
  counterFill: RED,
  counterBorder: null,
  highlightColor: "#ffe600",
  highlightWidth: 1,
  highlightOpacity: 3,
  smoothPen: false,
  effect: 2,
  spotlight: 2,
  recentColors: [],
};

const RECENT_LIMIT = 8;

/** 단계별 값(노트에 보이는 px). 노트 폭보다 넓은 그림은 노트에서 줄어 보이므로 그만큼 키워 그린다 */
const LEVEL_VALUES = {
  width: [0.75, 1, 1.5, 2, 3, 5, 8, 12],
  counterRadius: [10, 13, 16, 20, 26],
  highlightWidth: [10, 16, 24, 32, 44],
  // 형광펜 불투명도(%). 패널은 투명도로 보이므로 단계가 오를수록 옅다. 배율과 상관없다
  highlightOpacity: [80, 65, 50, 35, 20],
  mosaic: [6, 10, 14, 20, 28],
  blur: [4, 8, 12, 18, 26],
  // 스포트라이트 바깥에 섞는 흰색(%). 배율과 상관없다
  spotlight: [30, 45, 60, 70, 80],
} as const;

export type LevelKind = keyof typeof LEVEL_VALUES;

export function levelCount(kind: LevelKind): number {
  return LEVEL_VALUES[kind].length;
}

/** 선을 쓰는 도구의 굵기 칸 */
export type WidthKey = "width" | "arrowWidth" | "lineWidth" | "penWidth";

export function widthKeyOf(kind: "shape" | "arrow" | "line" | "pen"): WidthKey {
  return kind === "arrow" ? "arrowWidth" : kind === "line" ? "lineWidth" : kind === "pen" ? "penWidth" : "width";
}

/** 글자 크기 목록. −·+ 는 이 목록을 따라 움직인다(PowerPoint 처럼) */
export const TEXT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 80, 96] as const;
export const TEXT_SIZE_MIN = 6;
export const TEXT_SIZE_MAX = 200;

/** 글자 크기를 그림 크기에 맞춘 실제 px */
export function textPx(style: Pick<EditorStyle, "textSize">, scale: number): number {
  return Math.round(style.textSize * scale * 10) / 10;
}

/** 목록에서 한 칸 작게(-1)·크게(+1) */
export function stepTextSize(size: number, direction: -1 | 1): number {
  if (direction > 0) return TEXT_SIZES.find((candidate) => candidate > size) ?? Math.min(TEXT_SIZE_MAX, size + 8);
  return [...TEXT_SIZES].reverse().find((candidate) => candidate < size) ?? Math.max(TEXT_SIZE_MIN, size - 1);
}

export function levelValue(kind: LevelKind, level: number, scale: number): number {
  const values = LEVEL_VALUES[kind];
  const value = values[Math.max(0, Math.min(values.length - 1, Math.round(level)))] ?? values[0];
  return Math.round(value * scale * 100) / 100;
}

/** 값에 가장 가까운 단계 */
export function levelOf(kind: LevelKind, value: number, scale: number): number {
  let best = 0;
  for (let level = 1; level < levelCount(kind); level += 1) {
    if (Math.abs(levelValue(kind, level, scale) - value) < Math.abs(levelValue(kind, best, scale) - value)) best = level;
  }
  return best;
}

/** 반투명 채우기는 고른 색의 25% */
export function translucent(hex: string): string {
  return `${hex.slice(0, 7)}40`;
}

export function isTranslucent(color: string): boolean {
  return /^#[0-9a-f]{6}40$/i.test(color);
}

/** 다른 색으로 고른 색을 최근 색 맨 앞에 둔다. 팔레트·형광펜 색은 늘 보이므로 기록하지 않는다(8칸을 다른 색만 쓴다) */
export function withRecentColor(style: EditorStyle, hex: string): EditorStyle {
  const color = hex.toLowerCase();
  const listed = [...PALETTE_ROWS.flat(), ...HIGHLIGHT_COLORS].some((known) => known.hex.toLowerCase() === color);
  if (listed) return style;
  return { ...style, recentColors: [color, ...style.recentColors.filter((recent) => recent !== color)].slice(0, RECENT_LIMIT) };
}

const STORAGE_KEY = "devnote.imageEditor.style";
/** 굵기 단계표가 바뀌면 올린다. 없으면 0단계가 2px 이던 다섯 단계표로 저장한 값이다 */
const WIDTH_TABLE = 2;
const FIVE_LEVEL_OFFSET = 3;

export function loadStyle(): EditorStyle {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<EditorStyle> & { readonly widthTable?: number };
    // 예전에 저장한 "머리 없음"은 끝 화살표로 읽는다
    const arrowEnds = saved.arrowEnds === "both" ? "both" : "end";
    // 예전에는 글자 크기를 단계(0~4)로 저장했다
    const textSize = typeof saved.textSize === "number" && saved.textSize <= 4 ? ([14, 18, 24, 32, 44][Math.round(saved.textSize)] ?? DEFAULT_STYLE.textSize) : saved.textSize;
    // 예전에는 굵기 하나를 모든 도구가 같이 썼다
    const offset = saved.widthTable === WIDTH_TABLE ? 0 : FIVE_LEVEL_OFFSET;
    const level = (value: number | undefined, fallback: number): number => (typeof value === "number" ? value + offset : fallback);
    const width = level(saved.width, DEFAULT_STYLE.width);
    const widths = { width, arrowWidth: level(saved.arrowWidth, width), lineWidth: level(saved.lineWidth, width), penWidth: level(saved.penWidth, width) };
    return { ...DEFAULT_STYLE, ...saved, ...widths, arrowEnds, ...(textSize === undefined ? {} : { textSize }) };
  } catch {
    return DEFAULT_STYLE;
  }
}

export function saveStyle(style: EditorStyle): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...style, widthTable: WIDTH_TABLE }));
}
