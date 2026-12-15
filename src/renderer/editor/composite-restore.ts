import { bumpImageVersion } from "./asset-versions.js";
import { renderScene } from "./scene-render.js";

/** 이번 실행에서 이미 되살리려 한 이미지. 실패해도 다시 시도하지 않는다(깨진 원본으로 끝없이 돌지 않게). */
const attempted = new Set<string>();

/**
 * composite.png 가 없어 이미지를 못 읽으면 원본과 장면으로 다시 그려 넣는다. 합성 결과는 캐시라 지워도 된다(설계서 5절).
 * 되살렸으면 true.
 */
export async function restoreComposite(imageId: string): Promise<boolean> {
  if (attempted.has(imageId)) return false;
  attempted.add(imageId);
  try {
    await window.devnote.vault.restoreComposite(imageId, await renderScene(imageId, await window.devnote.vault.readScene(imageId)));
    bumpImageVersion(imageId);
    return true;
  } catch {
    return false;
  }
}
