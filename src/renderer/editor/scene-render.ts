import type { Scene } from "@shared/scene/index.js";

/** 이미지의 장면 하나를 합성 그림(PNG)으로 그린다. 그리는 엔진(Excalidraw)은 처음 그릴 때 읽는다. 큰 그림은 수백 ms 걸린다 */
export async function renderScene(imageId: string, scene: Scene): Promise<Uint8Array> {
  const { loadOriginal, loadPictures, renderComposite } = await import("../image-editor/composite.js");
  const image = await loadOriginal(imageId);
  try {
    return (await renderComposite(image, scene, await loadPictures(imageId, [scene]))).png;
  } finally {
    image.close();
  }
}
