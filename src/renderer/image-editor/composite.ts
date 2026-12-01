import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { assetUrl } from "@shared/ipc/contract.js";
import { visibleArea, type Scene } from "@shared/scene/index.js";
import { bakeEffects, effectRegions, isEffect } from "./effects.js";
import { CANVAS_BACKGROUND, canvasArea, sameRect, sceneElements } from "./excalidraw-scene.js";

/** 표시를 그린 캔버스 둘레 여백. 선 굵기·화살촉이 범위 밖으로 나가는 만큼 */
const OVERLAY_PADDING = 64;

/** 원본을 캔버스에 그릴 수 있게 읽는다. */
export async function loadOriginal(imageId: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl(imageId, "original.png"));
  if (!response.ok) throw new Error(`원본을 읽지 못했습니다 (${response.status})`);
  return createImageBitmap(await response.blob());
}

/**
 * 합성 결과 PNG(설계서 5.5). 자른 범위의 원본 → 가리기 → 표시. 표시는 편집 화면과 같은 엔진(Excalidraw)이 그린다.
 * 표시가 사진 밖으로 나가면 캔버스를 넓히고 흰 바탕을 깐다. 버전 1 장면도 같은 변환을 거쳐 그린다.
 */
export async function renderComposite(image: ImageBitmap, scene: Scene): Promise<{ readonly png: Uint8Array; readonly width: number; readonly height: number }> {
  const elements = sceneElements(scene).filter((element) => !element.isDeleted);
  const marks = elements.filter((element) => !isEffect(element as never));
  const baked = bakeEffects(image, effectRegions(elements as never));
  const shown = visibleArea(scene);
  const area = canvasArea(scene.base, shown, elements);
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(area.w)), Math.max(1, Math.round(area.h)));
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("캔버스를 만들지 못했습니다");
  if (!sameRect(area, shown)) {
    context.fillStyle = CANVAS_BACKGROUND;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(baked, shown.x, shown.y, shown.w, shown.h, shown.x - area.x, shown.y - area.y, shown.w, shown.h);
  if (marks.length > 0) {
    const overlay = await exportToCanvas({
      elements: marks as readonly ExcalidrawElement[],
      appState: { exportBackground: false, viewBackgroundColor: "transparent", exportScale: 1 },
      files: null,
      // 수평·수직 직선은 범위의 폭이나 높이가 0 이다. 여백을 둬 선 굵기까지 담는다
      exportPadding: OVERLAY_PADDING,
    });
    const [minX, minY] = getCommonBounds(marks as readonly ExcalidrawElement[]);
    context.drawImage(overlay, Math.round(minX - OVERLAY_PADDING - area.x), Math.round(minY - OVERLAY_PADDING - area.y));
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}
