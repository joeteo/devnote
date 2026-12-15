import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parseScene, pictureFileName, pictureIdsOf, type Scene } from "@shared/scene/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { readScene } from "./asset-store.js";
import { assetDirectory, type VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";
import type { TrashItem } from "./trash.js";
import { trashFolder } from "./trash-store.js";
import type { VersionStore } from "./versions.js";

/**
 * 노트에서 빠진 이미지 폴더와, 남은 폴더에서 장면이 더는 쓰지 않는 넣은 그림 파일을 OS 휴지통으로 보낸다(설계서 5.6절).
 * 폴더는 지금 노트·앱 휴지통의 노트·버전 기록 어디에서도 가리키지 않을 때, 그림 파일은 장면(scene.json)도 버전 기록의 장면도 가리키지 않을 때 보낸다.
 * 둘 다 7일 동안 손대지 않은 것만 보낸다.
 */

/** 이 기간 안에 만들거나 고친 이미지 폴더는 가리키는 노트가 없어도 둔다(잘라 낸 뒤 붙여 넣기, 붙여 넣고 저장 전) */
export const UNUSED_ASSET_GRACE_DAYS = 7;

const IMAGE_FOLDER = /^img_[0-9a-f]{12}$/;
const IMAGE_REFERENCE = /data-img="(img_[0-9a-f]{12})"/g;
const PICTURE_FILE = /^picture-.+\.png$/;

type VersionReferences = Pick<VersionStore, "allContents" | "allScenes">;

/**
 * 보관 기간이 지난 버전을 지운 뒤에 부른다. 그래야 그 버전만 가리키던 이미지도 함께 치운다.
 * 노트를 하나라도 읽지 못하면 던지고 아무것도 보내지 않는다.
 */
export async function trashUnusedAssets(layout: VaultLayout, versions: VersionReferences, trash: TrashItem, now: Date): Promise<void> {
  const cutoff = now.getTime() - UNUSED_ASSET_GRACE_DAYS * 24 * 60 * 60 * 1000;
  const unused = await unusedImageFolders(layout, versions, cutoff);
  // 하나가 실패해도 나머지는 보낸다. 실패한 것은 다음에 열 때 다시 해 본다
  for (const imageId of unused) await trash(assetDirectory(layout, imageId)).catch(() => undefined);
  await trashUnusedPictures(layout, versions, trash, cutoff, unused);
}

/** 어디에서도 가리키지 않고 cutoff 뒤로 손대지 않은 이미지 폴더의 ID */
async function unusedImageFolders(layout: VaultLayout, versions: VersionReferences, cutoff: number): Promise<Set<string>> {
  // 싼 것부터 읽고, 지울 후보가 다 빠지면 나머지는 읽지 않는다
  const sources = [() => htmlFilesUnder(layout.notes), () => htmlFilesUnder(trashFolder(layout)), () => versions.allContents()];
  const candidates = await untouchedImageFolders(layout, cutoff);
  for (const source of sources) {
    if (candidates.size === 0) return candidates;
    for await (const html of source()) {
      for (const match of html.matchAll(IMAGE_REFERENCE)) candidates.delete(match[1] ?? "");
      if (candidates.size === 0) return candidates;
    }
  }
  return candidates;
}

const pictureFilesOf = (scene: Scene): string[] => (scene.version === 2 ? pictureIdsOf(scene.elements).map(pictureFileName) : []);

/** 남은 이미지 폴더에서 지금 장면도 버전의 장면도 가리키지 않고 cutoff 뒤로 손대지 않은 넣은 그림 파일을 보낸다. 장면을 읽지 못한 폴더는 건너뛴다 */
async function trashUnusedPictures(layout: VaultLayout, versions: VersionReferences, trash: TrashItem, cutoff: number, skipped: ReadonlySet<string>): Promise<void> {
  /** 파일 경로. 열쇠는 "이미지 ID/파일 이름" */
  const candidates = new Map<string, string>();
  for (const imageId of await imageFolderNames(layout)) {
    if (skipped.has(imageId)) continue;
    const scene = await readScene(layout, imageId as ImageId).catch(() => null);
    if (scene === null || scene.version !== 2) continue;
    const used = new Set(pictureFilesOf(scene));
    const directory = assetDirectory(layout, imageId);
    for (const name of await readdir(toLongPath(directory)).catch(() => [] as string[])) {
      if (!PICTURE_FILE.test(name) || used.has(name)) continue;
      const path = join(directory, name);
      const modified = await stat(toLongPath(path)).then((info) => info.mtimeMs).catch(() => null);
      if (modified !== null && modified < cutoff) candidates.set(`${imageId}/${name}`, path);
    }
  }
  if (candidates.size === 0) return;
  for await (const { imageId, text } of versions.allScenes()) {
    const parsed = parseScene(text);
    if (parsed.ok) for (const name of pictureFilesOf(parsed.scene)) candidates.delete(`${imageId}/${name}`);
  }
  for (const path of candidates.values()) await trash(path).catch(() => undefined);
}

async function imageFolderNames(layout: VaultLayout): Promise<string[]> {
  try {
    return (await readdir(toLongPath(layout.assets))).filter((name) => IMAGE_FOLDER.test(name));
  } catch {
    return [];
  }
}

/** cutoff(ms) 뒤로 폴더나 그 안 파일을 고친 적이 없는 이미지 폴더의 ID */
async function untouchedImageFolders(layout: VaultLayout, cutoff: number): Promise<Set<string>> {
  const untouched = new Set<string>();
  for (const name of await imageFolderNames(layout)) {
    const modified = await latestModification(assetDirectory(layout, name)).catch(() => null);
    if (modified !== null && modified < cutoff) untouched.add(name);
  }
  return untouched;
}

async function latestModification(directory: string): Promise<number> {
  let latest = (await stat(toLongPath(directory))).mtimeMs;
  for (const name of await readdir(toLongPath(directory))) {
    latest = Math.max(latest, (await stat(toLongPath(join(directory, name)))).mtimeMs);
  }
  return latest;
}

/** directory 아래 모든 .html 파일의 내용. 폴더가 없으면 아무것도 내지 않는다. 읽다 실패하면 던져서 정리를 멈춘다 */
async function* htmlFilesUnder(directory: string): AsyncIterable<string> {
  let entries;
  try {
    entries = await readdir(toLongPath(directory), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* htmlFilesUnder(path);
    else if (entry.name.endsWith(".html")) yield await readFile(toLongPath(path), "utf8");
  }
}
