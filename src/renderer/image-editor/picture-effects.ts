import { getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawImageElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";
import { bakeEffects, canvasDataUrl, type EffectRegion } from "./effects.js";
import { EFFECT_OVERLAY_PREFIX, imageFile, isFrameElement } from "./excalidraw-scene.js";
import { pictureImageData } from "./pictures.js";

/**
 * 넣은 그림의 가리기(설계서 5.4). 가리기 영역에 걸린 그림마다 그림과 같은 자리·크기·회전·자르기로
 * 영역 안만 뭉갠 투명 그림을 만들어 그 그림 바로 위에 겹친다. 위에 그린 표시는 뭉개지 않는다
 */

export interface EffectTarget {
  readonly picture: ExcalidrawImageElement;
  readonly regions: readonly EffectRegion[];
}

/** 가리기 영역에 걸린 넣은 그림들 */
export function effectTargets(elements: readonly ExcalidrawElement[], allRegions: readonly EffectRegion[]): EffectTarget[] {
  // 스포트라이트는 캡처에만 건다
  const regions = allRegions.filter((region) => region.kind !== "spotlight");
  if (regions.length === 0) return [];
  return elements.flatMap((element) => {
    if (element.isDeleted || element.type !== "image" || isFrameElement(element) || element.fileId === null) return [];
    const [minX, minY, maxX, maxY] = getCommonBounds([element]);
    const hit = regions.filter((region) => region.x < maxX && region.x + region.w > minX && region.y < maxY && region.y + region.h > minY);
    return hit.length === 0 ? [] : [{ picture: element, regions: hit }];
  });
}

/** 그림 모양과 걸린 영역이 같으면 같은 문자열(다시 만들지 정한다) */
export function effectTargetKey({ picture, regions }: EffectTarget): string {
  const crop = picture.crop === null ? "" : [picture.crop.x, picture.crop.y, picture.crop.width, picture.crop.height].join(",");
  const shape = [picture.fileId, picture.x, picture.y, picture.width, picture.height, picture.angle, picture.scale.join(","), crop].join(":");
  return shape + "|" + regions.map((region) => [region.kind, region.x, region.y, region.w, region.h, region.strength].join(",")).join(";");
}

/** 그림 위에 겹칠 가리기 그림 파일. 그림의 원래 픽셀 크기로, 영역 밖은 투명하다 */
export async function renderEffectOverlay({ picture, regions }: EffectTarget, source: BinaryFileData, fileId: string): Promise<BinaryFileData> {
  // data: 주소는 fetch 로 읽지 못한다(앱 보안 설정). 그림 읽기는 배경 지우기와 같은 길로 한다
  const bitmap = await createImageBitmap(await pictureImageData(source.dataURL));
  const width = bitmap.width;
  const height = bitmap.height;
  const crop = picture.crop ?? { x: 0, y: 0, width, height };
  const shownWidth = Math.abs(picture.width) || 1;
  const shownHeight = Math.abs(picture.height) || 1;
  // 장면 좌표 → 그림 픽셀: 가운데로 옮겨 회전·뒤집기를 풀고, 보이는 크기를 자르기 범위 픽셀로 늘린다
  const toPixels = new DOMMatrix()
    .translate(crop.x, crop.y)
    .scale(crop.width / shownWidth, crop.height / shownHeight)
    .translate(shownWidth / 2, shownHeight / 2)
    .scale(Math.sign(picture.scale[0]) || 1, Math.sign(picture.scale[1]) || 1)
    .rotate((-picture.angle * 180) / Math.PI)
    .translate(-(picture.x + picture.width / 2), -(picture.y + picture.height / 2));
  const pixelsPerScene = (crop.width / shownWidth + crop.height / shownHeight) / 2;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no 2d context");
  for (const region of regions) {
    const whole = bakeEffects(bitmap, [{ ...region, x: 0, y: 0, w: width, h: height, strength: Math.max(1, region.strength * pixelsPerScene) }]);
    context.save();
    context.setTransform(toPixels);
    context.beginPath();
    context.rect(region.x, region.y, region.w, region.h);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clip();
    context.drawImage(whole, 0, 0);
    context.restore();
  }
  bitmap.close();
  return imageFile(fileId, await canvasDataUrl(canvas));
}

/** 그림 바로 위에 겹칠 요소(그림과 같은 자리·크기·회전·자르기, 고를 수 없다) */
export function effectOverlayElement(picture: ExcalidrawImageElement, fileId: string): ExcalidrawImageElement {
  const { customData: _customData, ...shape } = picture;
  return { ...shape, id: EFFECT_OVERLAY_PREFIX + picture.id, fileId: fileId as never, locked: true, groupIds: [], boundElements: null, link: null };
}

/** 결과 그림용: 표시 목록의 그림마다 가리기 그림을 바로 위에 끼운다 */
export async function withEffectOverlays(elements: readonly ExcalidrawElement[], regions: readonly EffectRegion[], files: BinaryFiles): Promise<{ readonly elements: ExcalidrawElement[]; readonly files: BinaryFiles }> {
  const targets = effectTargets(elements, regions);
  if (targets.length === 0) return { elements: [...elements], files };
  const overlays = new Map<string, ExcalidrawImageElement>();
  const added: Record<string, BinaryFileData> = {};
  for (const target of targets) {
    const source = files[target.picture.fileId as string];
    if (source === undefined) continue;
    const fileId = `effect-${target.picture.id}`;
    added[fileId] = await renderEffectOverlay(target, source, fileId);
    overlays.set(target.picture.id, effectOverlayElement(target.picture, fileId));
  }
  return {
    elements: elements.flatMap((element) => {
      const overlay = overlays.get(element.id);
      return overlay === undefined ? [element] : [element, overlay];
    }),
    files: { ...files, ...added },
  };
}
