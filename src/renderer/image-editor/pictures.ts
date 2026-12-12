import { restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { pictureIdsOf, type SceneElement, type SceneRect, type ScenePicture } from "@shared/scene/index.js";
import { canvasDataUrl } from "./effects.js";
import { imageFile, isFrameElement } from "./excalidraw-scene.js";

/** 넣은 그림의 긴 변 상한: 결과 그림 긴 변의 2배. 넘으면 줄여 넣는다 */
export function pictureLimit(area: SceneRect): number {
  return 2 * Math.max(area.w, area.h);
}

export interface ReadPicture {
  readonly id: string;
  readonly dataURL: string;
  readonly width: number;
  readonly height: number;
}

/** 그림 파일을 PNG 로 읽는다. 긴 변이 limit 을 넘으면 줄인다 */
export async function readPicture(blob: Blob, limit: number): Promise<ReadPicture> {
  const bitmap = await createImageBitmap(blob);
  try {
    const ratio = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
    return { id: crypto.randomUUID(), dataURL: await canvasDataUrl(canvas), width, height };
  } finally {
    bitmap.close();
  }
}

/** 끌어 놓기·붙여넣기에 든 그림 파일 */
export function pictureFilesOf(data: DataTransfer | null): File[] {
  if (data === null) return [];
  return [...data.files].filter((file) => file.type.startsWith("image/"));
}

/** 그림 요소. 가운데가 center 에 오고 크기는 size 다 */
export function pictureElement(picture: ReadPicture, center: { readonly x: number; readonly y: number }, size: { readonly w: number; readonly h: number }): ExcalidrawImageElement {
  const [element] = restoreElements(
    [
      {
        type: "image",
        id: crypto.randomUUID(),
        fileId: picture.id,
        x: center.x - size.w / 2,
        y: center.y - size.h / 2,
        width: size.w,
        height: size.h,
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

/** 화면에 맞춘 처음 크기: 보이는 범위의 60% 안, 그림 크기보다 크게 하지 않는다 */
export function fittedSize(picture: ReadPicture, visible: { readonly w: number; readonly h: number }): { readonly w: number; readonly h: number } {
  const ratio = Math.min(1, (visible.w * 0.6) / picture.width, (visible.h * 0.6) / picture.height);
  return { w: picture.width * ratio, h: picture.height * ratio };
}

/** 넣은 그림 요소인가(원본 바탕은 아니다) */
export function isPicture(element: ExcalidrawElement): element is ExcalidrawImageElement {
  return element.type === "image" && !isFrameElement(element);
}

/** 저장할 새 그림: 장면이 쓰는데 이미지 폴더에 아직 없는 것 */
export function newPictures(elements: readonly ExcalidrawElement[], files: BinaryFiles, stored: ReadonlySet<string>): ScenePicture[] {
  const ids = pictureIdsOf(elements.filter((element) => isPicture(element)) as unknown as SceneElement[]);
  return ids.filter((id) => !stored.has(id) && files[id] !== undefined).map((id) => ({ id, png: dataUrlBytes(files[id]?.dataURL ?? "") }));
}

export function dataUrlBytes(dataURL: string): Uint8Array {
  const binary = atob(dataURL.slice(dataURL.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** 엔진 파일로 바꾼 그림 */
export function pictureFile(picture: ReadPicture) {
  return imageFile(picture.id, picture.dataURL);
}

/** 그림의 배경 지우기 상태. 지우지 않았으면 null */
/** 배경을 지운 그림이 누른 자리. 그림 비율 u·v 와 남기기 여부 */
export type PictureMark = readonly [number, number, 0 | 1];

export function pictureRemoval(element: ExcalidrawElement): { readonly source: string; readonly tolerance: number; readonly marks: readonly PictureMark[] } | null {
  const source = element.customData?.["pictureSource"];
  const tolerance = element.customData?.["tolerance"];
  const saved = element.customData?.["removalMarks"];
  const marks = Array.isArray(saved)
    ? saved.filter((mark): mark is PictureMark => Array.isArray(mark) && mark.length === 3 && typeof mark[0] === "number" && typeof mark[1] === "number" && (mark[2] === 0 || mark[2] === 1))
    : [];
  return typeof source === "string" && typeof tolerance === "number" ? { source, tolerance, marks } : null;
}

/** 장면의 한 점이 그림(원본 그림)의 어디인가. 0~1 비율, 그림 밖이면 null. 회전·뒤집기·자르기를 따진다 */
export function pictureSpot(element: ExcalidrawImageElement, point: { readonly x: number; readonly y: number }): readonly [number, number] | null {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const cos = Math.cos(-element.angle);
  const sin = Math.sin(-element.angle);
  const dx = point.x - cx;
  const dy = point.y - cy;
  let u = (dx * cos - dy * sin + element.width / 2) / element.width;
  let v = (dx * sin + dy * cos + element.height / 2) / element.height;
  if (u < 0 || v < 0 || u > 1 || v > 1) return null;
  if (element.scale[0] < 0) u = 1 - u;
  if (element.scale[1] < 0) v = 1 - v;
  const crop = element.crop;
  if (crop === null) return [u, v];
  return [(crop.x + u * crop.width) / crop.naturalWidth, (crop.y + v * crop.height) / crop.naturalHeight];
}

/** 엔진 파일(data URL) → 픽셀 */
export async function pictureImageData(dataURL: string): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([dataUrlBytes(dataURL) as Uint8Array<ArrayBuffer>], { type: "image/png" }));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2d");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** 픽셀 → 새 그림(새 ID) */
export async function pictureFromImageData(data: ImageData): Promise<ReadPicture> {
  const canvas = new OffscreenCanvas(data.width, data.height);
  canvas.getContext("2d")?.putImageData(data, 0, 0);
  return { id: crypto.randomUUID(), dataURL: await canvasDataUrl(canvas), width: data.width, height: data.height };
}
