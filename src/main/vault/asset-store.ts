import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { emptyScene, serializeScene } from "@shared/scene/index.js";
import { createImageId, type ImageId } from "@shared/vault-model/index.js";
import { assetDirectory, type VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

export const ORIGINAL_FILE = "original.png";
export const SCENE_FILE = "scene.json";
/** 합성 결과 캐시. 지워도 원본과 장면으로 다시 만든다. */
export const COMPOSITE_FILE = "composite.png";

export type AssetFileName = typeof ORIGINAL_FILE | typeof SCENE_FILE | typeof COMPOSITE_FILE;

export interface ImportedImage {
  readonly imageId: ImageId;
  readonly width: number;
  readonly height: number;
  /** 새로 쓴 파일들의 절대 경로. */
  readonly files: readonly string[];
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 서명 8바이트, IHDR 길이·이름 8바이트 뒤에 너비·높이가 온다. */
const PNG_HEADER_LENGTH = 24;

/** PNG 머리의 너비·높이. PNG 가 아니면 null. */
export function pngSize(bytes: Uint8Array): { readonly width: number; readonly height: number } | null {
  if (bytes.length < PNG_HEADER_LENGTH) return null;
  if (PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

export function assetFile(layout: VaultLayout, imageId: ImageId, name: AssetFileName): string {
  return join(assetDirectory(layout, imageId), name);
}

/** 겹치지 않는 ID 로 이미지 폴더를 만든다. 폴더 만들기가 곧 ID 확정이다. */
async function claimImageDirectory(layout: VaultLayout): Promise<ImageId> {
  for (;;) {
    const imageId = createImageId();
    try {
      await mkdir(toLongPath(assetDirectory(layout, imageId)));
      return imageId;
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
    }
  }
}

/**
 * PNG 를 새 이미지 폴더에 넣는다. 같은 바이트라도 늘 새 폴더다 — 표시는 이미지마다 따로다.
 * 표시가 없으니 합성 결과는 원본과 같다.
 */
export async function importImage(layout: VaultLayout, png: Uint8Array): Promise<ImportedImage> {
  const size = pngSize(png);
  if (size === null) throw new Error("PNG 이미지가 아니다");

  const imageId = await claimImageDirectory(layout);
  const files = [
    assetFile(layout, imageId, ORIGINAL_FILE),
    assetFile(layout, imageId, SCENE_FILE),
    assetFile(layout, imageId, COMPOSITE_FILE),
  ] as const;
  await writeFile(toLongPath(files[0]), png);
  await writeFile(toLongPath(files[1]), serializeScene(emptyScene(size.width, size.height)), "utf8");
  await writeFile(toLongPath(files[2]), png);
  return { imageId, ...size, files };
}
