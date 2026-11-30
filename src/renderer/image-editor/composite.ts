import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { assetUrl } from "@shared/ipc/contract.js";
import { visibleArea, type Scene } from "@shared/scene/index.js";
import { bakeEffects, effectRegions, isEffect } from "./effects.js";
import { sceneElements } from "./excalidraw-scene.js";

/** 원본을 캔버스에 그릴 수 있게 읽는다. */
export async function loadOriginal(imageId: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl(imageId, "original.png"));
  if (!response.ok) throw new Error(`원본을 읽지 못했습니다 (${response.status})`);
  return createImageBitmap(await response.blob());
}

/**
 * 합성 결과 PNG(설계서 5.5). 자른 범위의 원본 → 가리기 → 표시. 표시는 편집 화면과 같은 엔진(Excalidraw)이 그린다.
 * 버전 1 장면도 같은 변환을 거쳐 그린다.
 */
export async function renderComposite(image: ImageBitmap, scene: Scene): Promise<Uint8Array> {
  const elements = sceneElements(scene).filter((element) => !element.isDeleted);
  const marks = elements.filter((element) => !isEffect(element as never));
  const baked = bakeEffects(image, effectRegions(elements as never));
  const area = visibleArea(scene);
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(area.w)), Math.max(1, Math.round(area.h)));
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("캔버스를 만들지 못했습니다");
  context.drawImage(baked, -area.x, -area.y);
  if (marks.length > 0) {
    const overlay = await exportToCanvas({
      elements: marks as readonly ExcalidrawElement[],
      appState: { exportBackground: false, viewBackgroundColor: "transparent", exportScale: 1 },
      files: null,
      exportPadding: 0,
    });
    const [minX, minY] = getCommonBounds(marks as readonly ExcalidrawElement[]);
    context.drawImage(overlay, Math.round(minX - area.x), Math.round(minY - area.y));
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}
