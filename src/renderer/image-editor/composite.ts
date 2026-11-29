import { assetUrl } from "@shared/ipc/contract.js";
import type { Scene } from "@shared/scene/index.js";
import { drawScene } from "./render-scene.js";

/** 원본을 캔버스에 그릴 수 있게 읽는다. */
export async function loadOriginal(imageId: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl(imageId, "original.png"));
  if (!response.ok) throw new Error(`원본을 읽지 못했습니다 (${response.status})`);
  return createImageBitmap(await response.blob());
}

/** 장면대로 합성한 PNG. 편집 화면과 같은 그리기 함수를 쓴다. */
export async function renderComposite(image: ImageBitmap, scene: Scene): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(1, 1);
  drawScene(canvas, image, scene);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}
