/**
 * 이미지 편집의 저장 형식. `assets/<이미지 ID>/scene.json` 한 파일이다(설계서 5절).
 * 버전 2 는 표시를 Excalidraw 요소로 둔다. 버전 1(앱이 직접 그리던 도형 목록)은 읽기만 하고, 편집기가 열 때 버전 2 로 바꾼다.
 * 좌표는 언제나 원본 이미지 기준이다. 자르기를 바꿔도 다시 계산하지 않는다.
 */

export const SCENE_VERSION = 2;
export const SCENE_V1 = 1;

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

export interface SceneSize {
  readonly w: number;
  readonly h: number;
}

/** 버전 1: 앱이 직접 그리던 도형 목록 */
export interface SceneV1 {
  readonly version: typeof SCENE_V1;
  readonly base: SceneSize;
  /** 자르기 범위(원본 기준 좌표, 사진 밖으로 넓힌 캔버스까지 걸칠 수 있다). null 이면 자르지 않음. */
  readonly crop: SceneRect | null;
  readonly shapes: readonly Shape[];
}

/** Excalidraw 요소 하나(JSON). 앱이 덧붙인 의미는 customData.devnote 에 둔다 */
export type SceneElement = Readonly<Record<string, unknown>> & { readonly id: string; readonly type: string };

/** 버전 2: 표시는 Excalidraw 요소. 원본 이미지는 요소로 두지 않는다 */
export interface SceneV2 {
  readonly version: typeof SCENE_VERSION;
  readonly base: SceneSize;
  readonly crop: SceneRect | null;
  readonly elements: readonly SceneElement[];
  /** 빈 캔버스로 만든 그림(원본은 흰 바탕). 편집기가 캔버스 칸(크기·배경)을 보인다 */
  readonly canvas?: true;
  /** 캔버스 배경색. 없으면 흰색 */
  readonly background?: string;
}

export type Scene = SceneV1 | SceneV2;

/** 원본과 결과가 다른 사진인가(표시나 자르기가 있다). 캔버스는 원본이 빈 바탕이라 아니다 */
export function isEditedPhoto(scene: Scene): boolean {
  if (scene.version === SCENE_VERSION) return scene.canvas !== true && (scene.crop !== null || scene.elements.length > 0);
  return scene.crop !== null || scene.shapes.length > 0;
}

/** 표시 요소에 쓸 수 있는 종류. 원본 이미지·프레임·임베드는 장면에 두지 않는다 */
export const SCENE_ELEMENT_TYPES = ["rectangle", "ellipse", "diamond", "arrow", "line", "freedraw", "text", "image"] as const;

/** 캔버스·캡처에 넣은 그림의 ID(엔진의 fileId). 그림은 이미지 폴더의 picture-<ID>.png 에 둔다 */
export const PICTURE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export function pictureFileName(id: string): `picture-${string}.png` {
  return `picture-${id}.png`;
}

/** 편집기에서 넣은 그림 한 장(PNG). 저장할 때 이미지 폴더에 쓴다 */
export interface ScenePicture {
  readonly id: string;
  readonly png: Uint8Array;
}

/** 장면이 쓰는 그림 ID(배경을 지운 그림은 지우기 전 그림도) */
export function pictureIdsOf(elements: readonly SceneElement[]): string[] {
  return [...new Set(elements.flatMap((element) => (element.type === "image" && element["isDeleted"] !== true ? [element["fileId"], pictureSourceOf(element)].filter((id): id is string => typeof id === "string") : [])))];
}

/** 배경을 지운 그림의 지우기 전 그림 ID */
export function pictureSourceOf(element: SceneElement): string | null {
  const data = element["customData"];
  const source = typeof data === "object" && data !== null ? (data as Record<string, unknown>)["pictureSource"] : undefined;
  return typeof source === "string" && PICTURE_ID_PATTERN.test(source) ? source : null;
}

/** 앱이 요소에 붙이는 의미(customData.devnote) */
export type DevnoteRole = "counter" | "mosaic" | "blur" | "spotlight" | "textbox" | "highlight" | "line";

export function emptyScene(width: number, height: number, canvas = false): SceneV2 {
  return { version: SCENE_VERSION, base: { w: width, h: height }, crop: null, elements: [], ...(canvas ? { canvas: true as const } : {}) };
}

/** 캔버스 기본 크기와 한도(px) */
export const CANVAS_DEFAULT = { w: 1600, h: 900 } as const;
export const CANVAS_MAX = 8000;

/** 같은 장면이면 늘 같은 바이트. git diff 로 읽을 수 있게 들여쓴다. */
export function serializeScene(scene: Scene): string {
  return `${JSON.stringify(scene, null, 2)}\n`;
}


export { parseScene } from "./parse.js";
export { PALETTE, PALETTE_ROWS, isPaletteColor, type PaletteColor, type PaletteColorId } from "./palette.js";
export { sceneText } from "./messages/index.js";
