import { assetUrl } from "@shared/ipc/contract.js";

/**
 * 편집한 이미지의 판 번호. 같은 주소면 Chromium 이 예전 그림을 그대로 보이므로 주소 끝에 붙여 새로 읽게 한다.
 * 앱을 켤 때마다 0 부터다 — 그때는 캐시가 비어 있다.
 */
const versions = new Map<string, number>();
const listeners = new Set<(imageId: string) => void>();

export function compositeUrl(imageId: string): string {
  const version = versions.get(imageId);
  const url = assetUrl(imageId, "composite.png");
  return version === undefined ? url : `${url}?v=${version}`;
}

export function bumpImageVersion(imageId: string): void {
  versions.set(imageId, (versions.get(imageId) ?? 0) + 1);
  for (const listener of listeners) listener(imageId);
}

/** 밖(AI 등)에서 표시를 고친 그림을 새로 읽게 한다. 등록 해제 함수를 돌려준다. */
export function followExternalImageChanges(): () => void {
  return window.devnote.vault.onExternalImageChange((imageIds) => {
    for (const imageId of imageIds) bumpImageVersion(imageId);
  });
}

/** 등록 해제 함수를 돌려준다. */
export function onImageVersion(listener: (imageId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
