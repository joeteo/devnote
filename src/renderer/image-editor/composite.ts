import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { assetUrl } from "@shared/ipc/contract.js";
import { pictureFileName, pictureIdsOf, type Scene } from "@shared/scene/index.js";
import { bakeEffects, blobDataUrl, effectRegions, isEffect } from "./effects.js";
import { backgroundOf, imageFile, insideImage, resultArea, sceneElements } from "./excalidraw-scene.js";
import { imageEditorText } from "./messages/index.js";
import { withEffectOverlays } from "./picture-effects.js";
import { drawingFontReady } from "../styles/fonts.js";

/** 표시를 그린 캔버스 둘레 여백. 선 굵기·화살촉이 범위 밖으로 나가는 만큼 */
const OVERLAY_PADDING = 64;

/** 원본을 캔버스에 그릴 수 있게 읽는다. */
export async function loadOriginal(imageId: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl(imageId, "original.png"));
  if (!response.ok) throw new Error(imageEditorText().originalLoadFailed(response.status));
  return createImageBitmap(await response.blob());
}

/** 장면의 넣은 그림들을 이미지 폴더에서 읽는다(엔진의 파일 형식). 없는 그림은 건너뛴다 */
export async function loadPictures(imageId: string, scenes: readonly Scene[]): Promise<BinaryFiles> {
  const ids = [...new Set(scenes.flatMap((scene) => (scene.version === 2 ? pictureIdsOf(scene.elements) : [])))];
  const loaded = await Promise.all(
    ids.map(async (id) => {
      const response = await fetch(assetUrl(imageId, pictureFileName(id)));
      if (!response.ok) return null;
      return imageFile(id, await blobDataUrl(await response.blob()));
    }),
  );
  return Object.fromEntries(loaded.flatMap((file) => (file === null ? [] : [[file.id, file]])));
}

/**
 * 합성 결과 PNG(설계서 5.5). 결과 범위(자르기가 있으면 그 범위, 없으면 표시까지 넓힌 캔버스)에 원본 → 가리기 → 표시.
 * 표시는 편집 화면과 같은 엔진(Excalidraw)이 그린다. 사진 밖은 흰 바탕이다. 버전 1 장면도 같은 변환을 거쳐 그린다.
 */
export async function renderComposite(image: ImageBitmap, scene: Scene, files: BinaryFiles = {}): Promise<{ readonly png: Uint8Array; readonly width: number; readonly height: number }> {
  const elements = sceneElements(scene).filter((element) => !element.isDeleted);
  const regions = effectRegions(elements as never);
  // 넣은 그림도 가리기 영역만큼 뭉갠다(그림 바로 위에 뭉갠 부분을 겹친다)
  const { elements: marks, files: drawnFiles } = await withEffectOverlays(elements.filter((element) => !isEffect(element as never)), regions, files);
  const baked = bakeEffects(image, regions);
  const area = resultArea(scene.base, elements, scene.crop);
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(area.w)), Math.max(1, Math.round(area.h)));
  const context = canvas.getContext("2d");
  if (context === null) throw new Error(imageEditorText().canvasCreateFailed);
  const blank = scene.version === 2 && scene.canvas === true;
  // 캔버스는 원본(흰 바탕) 대신 배경색을 깐다
  if (blank || !insideImage(scene.base, area)) {
    context.fillStyle = backgroundOf(scene);
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (!blank) context.drawImage(baked, -area.x, -area.y);
  if (marks.length > 0) {
    await drawingFontReady();
    const overlay = await exportToCanvas({
      elements: marks as readonly ExcalidrawElement[],
      appState: { exportBackground: false, viewBackgroundColor: "transparent", exportScale: 1 },
      files: drawnFiles,
      // 수평·수직 직선은 범위의 폭이나 높이가 0 이다. 여백을 둬 선 굵기까지 담는다
      exportPadding: OVERLAY_PADDING,
    });
    const [minX, minY] = getCommonBounds(marks as readonly ExcalidrawElement[]);
    context.drawImage(overlay, Math.round(minX - OVERLAY_PADDING - area.x), Math.round(minY - OVERLAY_PADDING - area.y));
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}
