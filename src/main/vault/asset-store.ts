import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { emptyScene, parseScene, pictureFileName, pictureIdsOf, serializeScene, type Scene, type ScenePicture } from "@shared/scene/index.js";
import { createImageId, type ImageId } from "@shared/vault-model/index.js";
import { assetDirectory, type VaultLayout } from "./layout.js";
import { writeAtomically } from "./atomic-write.js";
import { toLongPath } from "./path-guard.js";
import { vaultText } from "./messages/index.js";

export const ORIGINAL_FILE = "original.png";
export const SCENE_FILE = "scene.json";
/** 합성 결과 캐시. 지워도 원본과 장면으로 다시 만든다. */
export const COMPOSITE_FILE = "composite.png";

export type AssetFileName = typeof ORIGINAL_FILE | typeof SCENE_FILE | typeof COMPOSITE_FILE | `picture-${string}.png`;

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
/** 앱이 합성 결과를 쓰기 직전에 부른다. 워처가 그 쓰기를 밖에서 바뀐 그림으로 알리지 않게 한다 */
export type BeforeCompositeWrite = (path: string, compositePng: Uint8Array) => void;

export async function importImage(layout: VaultLayout, png: Uint8Array, beforeCompositeWrite?: BeforeCompositeWrite, canvas = false): Promise<ImportedImage> {
  const size = pngSize(png);
  if (size === null) throw new Error(vaultText().notPngImage);

  const imageId = await claimImageDirectory(layout);
  const files = [
    assetFile(layout, imageId, ORIGINAL_FILE),
    assetFile(layout, imageId, SCENE_FILE),
    assetFile(layout, imageId, COMPOSITE_FILE),
  ] as const;
  await writeFile(toLongPath(files[0]), png);
  await writeFile(toLongPath(files[1]), serializeScene(emptyScene(size.width, size.height, canvas)), "utf8");
  beforeCompositeWrite?.(files[2], png);
  await writeFile(toLongPath(files[2]), png);
  return { imageId, ...size, files };
}

/** 장면을 읽는다. 파일이 깨졌으면 이유와 함께 거부한다. */
export async function readScene(layout: VaultLayout, imageId: ImageId): Promise<Scene> {
  const parsed = parseScene(await readFile(toLongPath(assetFile(layout, imageId, SCENE_FILE)), "utf8"));
  if (!parsed.ok) throw new Error(vaultText().unreadableScene(parsed.reason));
  return parsed.scene;
}

/** 편집 결과를 쓴다. 합성 결과는 renderer 가 장면대로 그린 PNG 다. */
export async function writeImageEdit(
  layout: VaultLayout,
  imageId: ImageId,
  scene: Scene,
  compositePng: Uint8Array,
  pictures: readonly ScenePicture[] = [],
): Promise<readonly string[]> {
  const sceneFile = assetFile(layout, imageId, SCENE_FILE);
  const compositeFile = assetFile(layout, imageId, COMPOSITE_FILE);
  // 장면이 가리키는 그림을 먼저 쓴다(장면을 읽는 쪽이 없는 그림을 만나지 않게). 같은 ID 는 같은 그림이다
  const pictureFiles = pictures.map((picture) => assetFile(layout, imageId, pictureFileName(picture.id)));
  await Promise.all(pictures.map((picture, index) => writeAtomically(pictureFiles[index] as string, picture.png)));
  // 임시 파일에 쓰고 바꿔 끼운다. 쓰는 도중에 읽는 쪽(다른 프로그램, MCP)이 빈 파일을 보지 않는다.
  await writeAtomically(sceneFile, serializeScene(scene));
  await writeAtomically(compositeFile, compositePng);
  return [sceneFile, compositeFile, ...pictureFiles];
}

/** 버전 기록에서 되돌린 장면을 쓴다. 합성 그림이 없으면 지금 것을 지워 화면이 장면으로 다시 그리게 한다 */
export async function writeRestoredScene(layout: VaultLayout, imageId: ImageId, scene: Scene, compositePng: Uint8Array | null): Promise<void> {
  if (compositePng === null) {
    await rm(toLongPath(assetFile(layout, imageId, COMPOSITE_FILE)), { force: true });
    await writeAtomically(assetFile(layout, imageId, SCENE_FILE), serializeScene(scene));
  } else await writeImageEdit(layout, imageId, scene, compositePng);
}

/** 장면이 쓰는 넣은 그림을 다른 이미지 폴더로 복사한다. 없는 그림은 건너뛴다 */
export async function copyScenePictures(layout: VaultLayout, from: ImageId, to: ImageId, scene: Scene): Promise<void> {
  for (const name of scene.version === 2 ? pictureIdsOf(scene.elements).map(pictureFileName) : []) {
    await cp(toLongPath(assetFile(layout, from, name)), toLongPath(assetFile(layout, to, name))).catch(() => undefined);
  }
}

/** 합성 결과만 다시 쓴다. 캐시라 기록하지 않는다. 지워진 composite.png 를 되살릴 때 쓴다. */
export async function writeComposite(layout: VaultLayout, imageId: ImageId, compositePng: Uint8Array): Promise<void> {
  await writeAtomically(assetFile(layout, imageId, COMPOSITE_FILE), compositePng);
}

/** 이미지 폴더를 새 ID 로 복사한다. 같은 이미지를 가리키는 블록 하나를 떼어 낼 때 쓴다. */
export async function duplicateImage(layout: VaultLayout, imageId: ImageId, beforeCompositeWrite?: BeforeCompositeWrite): Promise<ImportedImage> {
  const scene = await readScene(layout, imageId);
  const copyId = await claimImageDirectory(layout);
  const names = [ORIGINAL_FILE, SCENE_FILE, COMPOSITE_FILE] as const;
  // 넣은 그림도 함께 옮긴다. 장면이 가리키는 그림이 없으면 사본에서 그림이 빠진다
  const pictures = scene.version === 2 ? pictureIdsOf(scene.elements).map(pictureFileName) : [];
  for (const name of [ORIGINAL_FILE, SCENE_FILE, ...pictures] as AssetFileName[]) await cp(toLongPath(assetFile(layout, imageId, name)), toLongPath(assetFile(layout, copyId, name)));
  const composite = await readFile(toLongPath(assetFile(layout, imageId, COMPOSITE_FILE)));
  beforeCompositeWrite?.(assetFile(layout, copyId, COMPOSITE_FILE), composite);
  await writeFile(toLongPath(assetFile(layout, copyId, COMPOSITE_FILE)), composite);
  const files = names.map((name) => assetFile(layout, copyId, name));
  return { imageId: copyId, width: scene.base.w, height: scene.base.h, files };
}

/** notes/ 아래 노트 파일들에서 이 이미지를 가리키는 블록 수. except 로 준 노트 파일은 세지 않는다. */
export async function countImageReferences(layout: VaultLayout, imageId: ImageId, except: string | null): Promise<number> {
  const needle = `data-img="${imageId}"`;
  let count = 0;
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(toLongPath(directory), { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith(".html") && path !== except) count += (await readFile(toLongPath(path), "utf8")).split(needle).length - 1;
    }
  };
  await walk(layout.notes);
  return count;
}
