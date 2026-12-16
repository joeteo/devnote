import { convertToExcalidrawElements, getCommonBounds, newElementWith, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { NOTE_WIDTH } from "@shared/render/note-width.js";
import { SCENE_VERSION, type Scene, type SceneElement, type SceneRect, type SceneSize, type SceneV2 } from "@shared/scene/index.js";
import { centerCounterLabels } from "./counter-labels.js";
import { isEffect } from "./effects.js";
import { migrateV1 } from "./migrate-v1.js";
import { imageScale } from "@shared/scene/mark-units.js";
import { BASE_ID, CANVAS_ID, CROP_ID, EFFECT_OVERLAY_PREFIX, PREVIOUS_BASE_ID, isEffectOverlay, isFrameElement } from "./frame-ids.js";

/**
 * scene.json ↔ Excalidraw 장면(설계서 5절). 원본 이미지는 요소로 저장하지 않고, 열 때 (0,0) 에 잠근 이미지로 깐다.
 * 자르기는 그 이미지의 자르기(엔진의 이미지 자르기)로 옮겨 다룬다.
 */

export { BASE_ID, CANVAS_ID, CROP_ID, EFFECT_OVERLAY_PREFIX, PREVIOUS_BASE_ID, isEffectOverlay, isFrameElement } from "./frame-ids.js";
export const CANVAS_BACKGROUND = "#ffffff";
/** 넓힐 때 바깥 표시와 가장자리 사이 여백(노트에 보이는 px) */
const CANVAS_PADDING = 16;

type Elements = readonly ExcalidrawElement[];

/** 장면의 표시 요소. 버전 1 이면 같은 모양의 요소로 바꾼다 */
export function sceneElements(scene: Scene): ExcalidrawElement[] {
  if (scene.version === 2) return restoreElements(scene.elements as never, null, { repairBindings: true });
  const migrated = migrateV1(scene);
  return centerCounterLabels(convertToExcalidrawElements(migrated.skeletons as never, { regenerateIds: true }));
}

/** 원본 이미지 요소. (0,0) 에 원본 크기 그대로 잠가 깐다. 자르기는 결과 범위로 따로 다룬다 */
export function baseImageElement(base: SceneSize, fileId: string): ExcalidrawImageElement {
  const area = { x: 0, y: 0, w: base.w, h: base.h };
  const [element] = restoreElements(
    [
      {
        type: "image",
        id: BASE_ID,
        fileId,
        x: area.x,
        y: area.y,
        width: area.w,
        height: area.h,
        locked: true,
        status: "saved",
        scale: [1, 1],
        strokeColor: "transparent",
        backgroundColor: "transparent",
        roughness: 0,
        crop: null,
      } as never,
    ],
    null,
  );
  return element as ExcalidrawImageElement;
}

export function imageFile(id: string, dataURL: string): BinaryFileData {
  return { id: id as BinaryFileData["id"], dataURL: dataURL as BinaryFileData["dataURL"], mimeType: "image/png", created: Date.now() };
}

/** 장면의 자르기 범위. 없으면 null */
export function cropOf(elements: Elements): SceneRect | null {
  const crop = elements.find((element) => element.id === CROP_ID && !element.isDeleted);
  return crop === undefined ? null : { x: Math.round(crop.x), y: Math.round(crop.y), w: Math.max(1, Math.round(crop.width)), h: Math.max(1, Math.round(crop.height)) };
}

/** 자르기 범위를 담는 보이지 않는 잠근 요소 */
export function cropElement(rect: SceneRect): ExcalidrawElement {
  const [element] = restoreElements(
    [{ type: "rectangle", id: CROP_ID, x: rect.x, y: rect.y, width: rect.w, height: rect.h, locked: true, opacity: 0, strokeColor: "transparent", backgroundColor: "transparent", roughness: 0, roundness: null } as never],
    null,
  );
  return element as ExcalidrawElement;
}

/** 장면을 열 때 깔 앱 요소들: 원본 이미지와(있으면) 자르기 범위 */
export function frameElements(base: SceneSize, crop: SceneRect | null, fileId: string): ExcalidrawElement[] {
  return [baseImageElement(base, fileId), ...(crop === null ? [] : [cropElement(crop)])];
}

/** 엔진의 요소 목록 → 저장할 장면 */
export function sceneFromElements(base: SceneSize, elements: Elements, canvas = false): SceneV2 {
  const background = canvasColorOf(elements);
  return {
    version: SCENE_VERSION,
    base,
    crop: cropOf(elements),
    elements: elements.filter((element) => !isFrameElement(element) && !element.isDeleted) as unknown as SceneElement[],
    ...(canvas ? { canvas: true as const } : {}),
    ...(canvas && background !== CANVAS_BACKGROUND ? { background } : {}),
  };
}

/** 캔버스의 원본 요소. 흰 원본은 숨기고 배경색을 이 요소에 적어, 색 바꾸기가 엔진의 되돌리기 기록에 남는다 */
export function canvasBaseElement(element: ExcalidrawElement, color: string): ExcalidrawElement {
  return newElementWith(element, { opacity: 0, backgroundColor: color });
}

/** 편집 중인 캔버스의 배경색 */
export function canvasColorOf(elements: Elements): string {
  const color = elements.find((element) => element.id === BASE_ID)?.backgroundColor;
  return color === undefined || color === "transparent" ? CANVAS_BACKGROUND : color;
}

/** 캔버스의 배경색(캔버스가 아니면 흰색) */
export function backgroundOf(scene: Scene): string {
  return scene.version === 2 && scene.canvas === true ? (scene.background ?? CANVAS_BACKGROUND) : CANVAS_BACKGROUND;
}

/**
 * 결과 그림의 범위. 자르기가 있으면 그 범위, 없으면 원본에 표시가 밖으로 나간 만큼 여백을 두고 넓힌 범위.
 * 가리기는 사진에만 걸리므로 넓히지 않는다.
 */
export function resultArea(base: SceneSize, elements: Elements, crop: SceneRect | null): SceneRect {
  return crop ?? canvasArea(base, elements);
}

/** 자르기 전 캔버스: 원본에 표시가 밖으로 나간 만큼 여백을 두고 넓힌 범위 */
export function canvasArea(base: SceneSize, elements: Elements): SceneRect {
  const image = { x: 0, y: 0, w: base.w, h: base.h };
  const marks = elements.filter((element) => !element.isDeleted && !isFrameElement(element) && !isEffect(element as never));
  if (marks.length === 0) return image;
  const [minX, minY, maxX, maxY] = getCommonBounds(marks);
  // 합성할 때는 노트를 모르므로 세로 노트 폭 기준이다
  const padding = CANVAS_PADDING * imageScale(base, NOTE_WIDTH);
  const left = minX < 0 ? Math.floor(minX - padding) : 0;
  const top = minY < 0 ? Math.floor(minY - padding) : 0;
  const right = maxX > base.w ? Math.ceil(maxX + padding) : base.w;
  const bottom = maxY > base.h ? Math.ceil(maxY + padding) : base.h;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** 범위가 원본 사진 안에 들어가는가(넓힌 흰 바탕이 필요 없는가) */
export function insideImage(base: SceneSize, area: SceneRect): boolean {
  return area.x >= 0 && area.y >= 0 && area.x + area.w <= base.w && area.y + area.h <= base.h;
}

/** 두 범위가 겹치는 부분. 겹치지 않으면 null */
export function intersect(a: SceneRect, b: SceneRect): SceneRect | null {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}

export function sameRect(a: SceneRect, b: SceneRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** 넓힌 캔버스의 흰 바탕. 원본 아래에 잠가 깐다 */
export function canvasElement(area: SceneRect, color: string = CANVAS_BACKGROUND): ExcalidrawElement {
  const [element] = restoreElements(
    [
      {
        type: "rectangle",
        id: CANVAS_ID,
        x: area.x,
        y: area.y,
        width: area.w,
        height: area.h,
        locked: true,
        strokeColor: "transparent",
        backgroundColor: color,
        fillStyle: "solid",
        strokeWidth: 0,
        roughness: 0,
        roundness: null,
      } as never,
    ],
    null,
  );
  return element as ExcalidrawElement;
}
