import { convertToExcalidrawElements, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { SCENE_VERSION, type Scene, type SceneElement, type SceneRect, type SceneSize, type SceneV2 } from "@shared/scene/index.js";
import { centerCounterLabels } from "./counter-labels.js";
import { migrateV1 } from "./migrate-v1.js";

/**
 * scene.json ↔ Excalidraw 장면(설계서 5절). 원본 이미지는 요소로 저장하지 않고, 열 때 (0,0) 에 잠근 이미지로 깐다.
 * 자르기는 그 이미지의 자르기(엔진의 이미지 자르기)로 옮겨 다룬다.
 */

export const BASE_ID = "devnote-base";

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
    elements: elements.filter((element) => element.id !== BASE_ID && !element.isDeleted) as unknown as SceneElement[],
  };
}
