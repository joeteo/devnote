import { convertToExcalidrawElements, getCommonBounds, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { SCENE_VERSION, type Scene, type SceneElement, type SceneRect, type SceneSize, type SceneV2 } from "@shared/scene/index.js";
import { centerCounterLabels } from "./counter-labels.js";
import { isEffect } from "./effects.js";
import { migrateV1 } from "./migrate-v1.js";
import { imageScale } from "./style.js";

/**
 * scene.json ↔ Excalidraw 장면(설계서 5절). 원본 이미지는 요소로 저장하지 않고, 열 때 (0,0) 에 잠근 이미지로 깐다.
 * 자르기는 그 이미지의 자르기(엔진의 이미지 자르기)로 옮겨 다룬다.
 */

export const BASE_ID = "devnote-base";
/** 넓힌 캔버스의 바탕. 표시가 사진 밖으로 나가면 편집 화면에 깔고, 저장하지 않는다 */
export const CANVAS_ID = "devnote-canvas";
/** 가리기를 다시 구울 때 새 바탕이 다 읽힐 때까지 아래에 남겨 두는 옛 바탕 */
export const PREVIOUS_BASE_ID = "devnote-base-previous";
export const CANVAS_BACKGROUND = "#ffffff";
/** 넓힐 때 바깥 표시와 가장자리 사이 여백(1600px 기준) */
const CANVAS_PADDING = 16;

/** 앱이 까는 요소(원본 이미지·넓힌 바탕). 표시가 아니다 */
export function isFrameElement(element: { readonly id: string }): boolean {
  return element.id === BASE_ID || element.id === CANVAS_ID || element.id === PREVIOUS_BASE_ID;
}

type Elements = readonly ExcalidrawElement[];

/** 장면의 표시 요소. 버전 1 이면 같은 모양의 요소로 바꾼다 */
export function sceneElements(scene: Scene): ExcalidrawElement[] {
  if (scene.version === 2) return restoreElements(scene.elements as never, null, { repairBindings: true });
  const migrated = migrateV1(scene);
  return centerCounterLabels(convertToExcalidrawElements(migrated.skeletons as never, { regenerateIds: true }));
}

/** 원본 이미지 요소. 자르기가 있으면 그 범위만 보인다 */
export function baseImageElement(base: SceneSize, crop: SceneRect | null, fileId: string): ExcalidrawImageElement {
  const area = crop ?? { x: 0, y: 0, w: base.w, h: base.h };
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
        crop: crop === null ? null : { x: crop.x, y: crop.y, width: crop.w, height: crop.h, naturalWidth: base.w, naturalHeight: base.h },
      } as never,
    ],
    null,
  );
  return element as ExcalidrawImageElement;
}

export function imageFile(id: string, dataURL: string): BinaryFileData {
  return { id: id as BinaryFileData["id"], dataURL: dataURL as BinaryFileData["dataURL"], mimeType: "image/png", created: Date.now() };
}

/** 원본 이미지 요소의 자르기를 원본 좌표 범위로. 전체면 null */
export function cropOf(base: SceneSize, element: ExcalidrawElement | undefined): SceneRect | null {
  if (element?.type !== "image" || element.crop === null) return null;
  const { x, y, width, height } = element.crop;
  const crop = { x: Math.round(x), y: Math.round(y), w: Math.round(width), h: Math.round(height) };
  return crop.x <= 0 && crop.y <= 0 && crop.w >= base.w && crop.h >= base.h ? null : crop;
}

/** 엔진의 요소 목록 → 저장할 장면 */
export function sceneFromElements(base: SceneSize, elements: Elements): SceneV2 {
  const baseElement = elements.find((element) => element.id === BASE_ID);
  return {
    version: SCENE_VERSION,
    base,
    crop: cropOf(base, baseElement),
    elements: elements.filter((element) => !isFrameElement(element) && !element.isDeleted) as unknown as SceneElement[],
  };
}

/**
 * 결과 그림의 범위. 표시가 보이는 사진 범위(image)를 벗어나면 그 표시까지 여백을 두고 넓힌다.
 * 자른 쪽 가장자리는 넓히지 않는다(그쪽 표시는 사진과 함께 잘린다). 가리기는 사진에만 걸리므로 넓히지 않는다.
 */
export function canvasArea(base: SceneSize, image: SceneRect, elements: Elements): SceneRect {
  const marks = elements.filter((element) => !element.isDeleted && !isFrameElement(element) && !isEffect(element as never));
  if (marks.length === 0) return image;
  const [minX, minY, maxX, maxY] = getCommonBounds(marks);
  const padding = CANVAS_PADDING * imageScale(base);
  const right0 = image.x + image.w;
  const bottom0 = image.y + image.h;
  const left = image.x <= 0 && minX < image.x ? Math.floor(minX - padding) : image.x;
  const top = image.y <= 0 && minY < image.y ? Math.floor(minY - padding) : image.y;
  const right = right0 >= base.w && maxX > right0 ? Math.ceil(maxX + padding) : right0;
  const bottom = bottom0 >= base.h && maxY > bottom0 ? Math.ceil(maxY + padding) : bottom0;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function sameRect(a: SceneRect, b: SceneRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** 넓힌 캔버스의 흰 바탕. 원본 아래에 잠가 깐다 */
export function canvasElement(area: SceneRect): ExcalidrawElement {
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
        backgroundColor: CANVAS_BACKGROUND,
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
