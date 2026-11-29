import { PALETTE_ROWS, type Scene, type Shape, type ShapeType, type TextShape } from "@shared/scene/index.js";

/** 이미지 편집 도구 12종(설계서 5.1). 단축키는 한 글자다. */
export type ToolId = "select" | "rect" | "ellipse" | "arrow" | "line" | "pen" | "highlight" | "text" | "counter" | "mosaic" | "blur" | "crop";

export interface ToolInfo {
  readonly id: ToolId;
  readonly name: string;
  readonly key: string;
}

/** 레일 순서. null 은 구분선 자리. */
export const TOOL_RAIL: readonly (ToolInfo | null)[] = [
  { id: "select", name: "선택", key: "V" },
  null,
  { id: "rect", name: "사각형", key: "R" },
  { id: "ellipse", name: "동그라미", key: "O" },
  { id: "arrow", name: "화살표", key: "A" },
  { id: "line", name: "선", key: "L" },
  { id: "pen", name: "자유 펜", key: "P" },
  { id: "highlight", name: "형광", key: "H" },
  { id: "text", name: "텍스트", key: "T" },
  { id: "counter", name: "번호", key: "N" },
  null,
  { id: "mosaic", name: "모자이크", key: "M" },
  { id: "blur", name: "블러", key: "B" },
  null,
  { id: "crop", name: "자르기", key: "C" },
];

export const TOOLS: readonly ToolInfo[] = TOOL_RAIL.filter((tool): tool is ToolInfo => tool !== null);

export function toolByKey(key: string): ToolInfo | undefined {
  return TOOLS.find((tool) => tool.key === key.toUpperCase());
}

/** 도형을 만든 도구. 고른 도형의 설정을 보일 때 쓴다. */
export function toolOfShape(type: ShapeType): ToolId {
  return type === "highlight" ? "highlight" : type;
}

export type FillMode = "none" | "translucent";
/** 텍스트 배경. 사각형 채우기와 같은 세 상태(설계서 5.4). */
export type BackgroundMode = "none" | "solid" | "translucent";

/** 도구마다 따로 기억하는 설정. 색은 팔레트 값이다. */
export interface ToolSettings {
  readonly color: string;
  /** 굵기·크기·블록·반경의 단계. 0~4 */
  readonly level: number;
  /** 사각형·동그라미 */
  readonly fill: FillMode;
  /** 텍스트 */
  readonly background: BackgroundMode;
  readonly backgroundColor: string;
  /** 번호의 숫자 색 */
  readonly numberColor: string;
}

const [TOP_ROW = [], ACCENT_ROW = []] = PALETTE_ROWS;
const RED = TOP_ROW[0]?.hex ?? "#f03e3e";
const BLUE = TOP_ROW[4]?.hex ?? "#1c7ed6";
const BLACK = TOP_ROW[6]?.hex ?? "#212529";
const NEON_YELLOW = ACCENT_ROW[0]?.hex ?? "#ffe600";
const WHITE = TOP_ROW[7]?.hex ?? "#ffffff";

const BASE: Omit<ToolSettings, "color" | "level"> = { fill: "none", background: "none", backgroundColor: WHITE, numberColor: WHITE };

/** 사각형·동그라미·번호는 빨강, 화살표·텍스트는 파랑, 선·자유 펜은 검정으로 시작한다(설계서 5.3). */
export const DEFAULT_SETTINGS: Readonly<Record<ToolId, ToolSettings>> = {
  select: { ...BASE, color: RED, level: 1 },
  rect: { ...BASE, color: RED, level: 1 },
  ellipse: { ...BASE, color: RED, level: 1 },
  arrow: { ...BASE, color: BLUE, level: 1 },
  line: { ...BASE, color: BLACK, level: 1 },
  pen: { ...BASE, color: BLACK, level: 1 },
  highlight: { ...BASE, color: NEON_YELLOW, level: 2 },
  text: { ...BASE, color: BLUE, level: 1 },
  counter: { ...BASE, color: RED, level: 1 },
  mosaic: { ...BASE, color: RED, level: 2 },
  blur: { ...BASE, color: RED, level: 2 },
  crop: { ...BASE, color: RED, level: 0 },
};

/** 반투명 배경의 불투명도 */
export const TRANSLUCENT_BACKGROUND = 0.6;

/** 형광은 고른 색을 이 불투명도로 칠한다. 행을 고르는 것이 곧 세기를 고르는 것이다. */
export const HIGHLIGHT_OPACITY = 0.4;
export const FILL_OPACITY = 0.18;

export const LEVEL_COUNT = 5;

/** 단계별 값(원본 1600px 기준). 큰 캡처에서도 같은 느낌이 나게 원본 크기에 비례한다. */
const LEVEL_VALUES = {
  width: [2, 3, 5, 8, 12],
  textSize: [14, 18, 24, 32, 44],
  counterSize: [10, 13, 16, 20, 26],
  block: [6, 10, 14, 20, 28],
  radius: [4, 8, 12, 18, 26],
} as const;

export type LevelKind = keyof typeof LEVEL_VALUES;

export function imageScaleOf(scene: Scene): number {
  return Math.max(1, Math.max(scene.base.w, scene.base.h) / 1600);
}

export function levelValue(kind: LevelKind, level: number, scene: Scene): number {
  const values = LEVEL_VALUES[kind];
  const value = values[Math.max(0, Math.min(values.length - 1, level))] ?? values[0];
  return Math.round(value * imageScaleOf(scene) * 10) / 10;
}

/** 저장된 값에 가장 가까운 단계. */
export function levelOf(kind: LevelKind, value: number, scene: Scene): number {
  let best = 0;
  for (let level = 1; level < LEVEL_COUNT; level += 1) {
    if (Math.abs(levelValue(kind, level, scene) - value) < Math.abs(levelValue(kind, best, scene) - value)) best = level;
  }
  return best;
}

/** 도구의 단계가 무엇을 정하는가. 없으면 null. */
export function levelKindOf(tool: ToolId): LevelKind | null {
  switch (tool) {
    case "rect":
    case "ellipse":
    case "arrow":
    case "line":
    case "pen":
      return "width";
    case "text":
      return "textSize";
    case "counter":
      return "counterSize";
    case "mosaic":
      return "block";
    case "blur":
      return "radius";
    default:
      return null;
  }
}

/** 고른 도형의 설정. 패널이 이 값을 보이고, 바꾸면 도형에 바로 적용한다. */
export function settingsOfShape(shape: Shape, scene: Scene): Partial<ToolSettings> {
  switch (shape.type) {
    case "rect":
    case "ellipse":
      return { color: shape.stroke ?? shape.fill ?? RED, level: levelOf("width", shape.width, scene), fill: shape.fill === null ? "none" : "translucent" };
    case "arrow":
    case "line":
    case "pen":
      return { color: shape.stroke, level: levelOf("width", shape.width, scene) };
    case "highlight":
      return { color: shape.fill };
    case "text":
      return {
        color: shape.color,
        level: levelOf("textSize", shape.size, scene),
        background: shape.background === null ? "none" : (shape.backgroundOpacity ?? 1) < 1 ? "translucent" : "solid",
        ...(shape.background === null ? {} : { backgroundColor: shape.background }),
      };
    case "counter":
      return { color: shape.fill, level: levelOf("counterSize", shape.size, scene), numberColor: shape.textColor };
    case "mosaic":
      return { level: levelOf("block", shape.block, scene) };
    case "blur":
      return { level: levelOf("radius", shape.radius, scene) };
  }
}

/** 설정을 도형에 입힌다. 모양과 위치는 그대로 둔다. */
export function applySettings(shape: Shape, settings: ToolSettings, scene: Scene): Shape {
  switch (shape.type) {
    case "rect":
    case "ellipse": {
      const { fillOpacity: _ignored, ...rest } = shape;
      const width = levelValue("width", settings.level, scene);
      return settings.fill === "none"
        ? { ...rest, stroke: settings.color, width, fill: null }
        : { ...rest, stroke: settings.color, width, fill: settings.color, fillOpacity: FILL_OPACITY };
    }
    case "arrow":
    case "line":
    case "pen":
      return { ...shape, stroke: settings.color, width: levelValue("width", settings.level, scene) };
    case "highlight":
      return { ...shape, fill: settings.color };
    case "text":
      return { ...textStyle(settings, scene), x: shape.x, y: shape.y, text: shape.text };
    case "counter":
      return { ...shape, fill: settings.color, textColor: settings.numberColor, size: levelValue("counterSize", settings.level, scene) };
    case "mosaic":
      return { ...shape, block: levelValue("block", settings.level, scene) };
    case "blur":
      return { ...shape, radius: levelValue("radius", settings.level, scene) };
  }
}

/** 텍스트 도구 설정으로 만든 글자 모양. 위치와 내용은 부르는 쪽이 채운다. */
export function textStyle(settings: ToolSettings, scene: Scene): Omit<TextShape, "x" | "y" | "text"> {
  const size = levelValue("textSize", settings.level, scene);
  if (settings.background === "none") return { type: "text", size, color: settings.color, background: null };
  return {
    type: "text",
    size,
    color: settings.color,
    background: settings.backgroundColor,
    ...(settings.background === "translucent" ? { backgroundOpacity: TRANSLUCENT_BACKGROUND } : {}),
  };
}
