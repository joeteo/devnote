/**
 * 이미지 편집의 저장 형식. `assets/<이미지 ID>/scene.json` 한 파일이다.
 * 도형 좌표는 언제나 원본 이미지 기준이다(설계서 5절). 자르기를 바꿔도 다시 계산하지 않는다.
 */

export const SCENE_VERSION = 1;

export interface SceneRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type Point = readonly [number, number];

export interface RectShape extends SceneRect {
  readonly type: "rect";
  readonly stroke: string | null;
  readonly width: number;
  readonly fill: string | null;
  readonly fillOpacity?: number;
}

export interface EllipseShape {
  readonly type: "ellipse";
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly stroke: string | null;
  readonly width: number;
  readonly fill: string | null;
  readonly fillOpacity?: number;
}

export interface PathShape {
  readonly type: "line" | "arrow" | "pen";
  readonly points: readonly Point[];
  readonly stroke: string;
  readonly width: number;
}

export interface HighlightShape extends SceneRect {
  readonly type: "highlight";
  readonly fill: string;
  readonly opacity: number;
}

export interface TextShape {
  readonly type: "text";
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly size: number;
  readonly color: string;
  readonly background: string | null;
  readonly backgroundOpacity?: number;
}

export interface CounterShape {
  readonly type: "counter";
  readonly cx: number;
  readonly cy: number;
  readonly value: number;
  readonly fill: string;
  readonly textColor: string;
  readonly size: number;
}

export interface MosaicShape extends SceneRect {
  readonly type: "mosaic";
  readonly block: number;
}

export interface BlurShape extends SceneRect {
  readonly type: "blur";
  readonly radius: number;
}

export type Shape = RectShape | EllipseShape | PathShape | HighlightShape | TextShape | CounterShape | MosaicShape | BlurShape;
export type ShapeType = Shape["type"];

export interface Scene {
  readonly version: typeof SCENE_VERSION;
  readonly base: { readonly w: number; readonly h: number };
  /** 자르기 범위. null 이면 전체 이미지. */
  readonly crop: SceneRect | null;
  readonly shapes: readonly Shape[];
}

export function emptyScene(width: number, height: number): Scene {
  return { version: SCENE_VERSION, base: { w: width, h: height }, crop: null, shapes: [] };
}

/** 같은 장면이면 늘 같은 바이트. git diff 로 읽을 수 있게 들여쓴다. */
export function serializeScene(scene: Scene): string {
  return `${JSON.stringify(scene, null, 2)}\n`;
}

/** 보이는 범위. 자르기가 없으면 원본 전체. */
export function visibleArea(scene: Scene): SceneRect {
  return scene.crop ?? { x: 0, y: 0, w: scene.base.w, h: scene.base.h };
}

export { parseScene } from "./parse.js";
export { PALETTE, PALETTE_ROWS, isPaletteColor, type PaletteColor } from "./palette.js";
