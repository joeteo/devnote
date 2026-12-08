import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { assetDirectory, type VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";
import type { TrashItem } from "./trash.js";
import { trashFolder } from "./trash-store.js";
import type { VersionStore } from "./versions.js";

/**
 * 노트에서 빠진 이미지 폴더를 OS 휴지통으로 보낸다(설계서 5.6절).
 * 지금 노트·앱 휴지통의 노트·버전 기록 어디에서도 가리키지 않고, 7일 동안 손대지 않은 폴더만 보낸다.
 */

/** 이 기간 안에 만들거나 고친 이미지 폴더는 가리키는 노트가 없어도 둔다(잘라 낸 뒤 붙여 넣기, 붙여 넣고 저장 전) */
export const UNUSED_ASSET_GRACE_DAYS = 7;

const IMAGE_FOLDER = /^img_[0-9a-f]{12}$/;
const IMAGE_REFERENCE = /data-img="(img_[0-9a-f]{12})"/g;

/**
 * 보관 기간이 지난 버전을 지운 뒤에 부른다. 그래야 그 버전만 가리키던 이미지도 함께 치운다.
 * 노트를 하나라도 읽지 못하면 던지고 아무것도 보내지 않는다.
 */
export async function trashUnusedAssets(layout: VaultLayout, versions: Pick<VersionStore, "allContents">, trash: TrashItem, now: Date): Promise<void> {
  // 싼 것부터 읽고, 지울 후보가 다 빠지면 나머지는 읽지 않는다
  const sources = [() => htmlFilesUnder(layout.notes), () => htmlFilesUnder(trashFolder(layout)), () => versions.allContents()];
  const candidates = await untouchedImageFolders(layout, now.getTime() - UNUSED_ASSET_GRACE_DAYS * 24 * 60 * 60 * 1000);
  for (const source of sources) {
    if (candidates.size === 0) return;
    for await (const html of source()) {
      for (const match of html.matchAll(IMAGE_REFERENCE)) candidates.delete(match[1] ?? "");
      if (candidates.size === 0) return;
    }
  }
  // 하나가 실패해도 나머지는 보낸다. 실패한 것은 다음에 열 때 다시 해 본다
  for (const imageId of candidates) await trash(assetDirectory(layout, imageId)).catch(() => undefined);
}

/** cutoff(ms) 뒤로 폴더나 그 안 파일을 고친 적이 없는 이미지 폴더의 ID */
async function untouchedImageFolders(layout: VaultLayout, cutoff: number): Promise<Set<string>> {
  let names: string[];
  try {
    names = await readdir(toLongPath(layout.assets));
  } catch {
    return new Set();
  }
  const untouched = new Set<string>();
  for (const name of names) {
    if (!IMAGE_FOLDER.test(name)) continue;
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
