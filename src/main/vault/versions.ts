import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { ImageId } from "@shared/vault-model/index.js";
import type { VaultLayout } from "./layout.js";
import { SCENE_FILE, assetFile } from "./asset-store.js";
import { removeTreeWithRetry, renameWithRetry } from "./fs-retry.js";
import { toLongPath } from "./path-guard.js";
import { vaultText } from "./messages/index.js";

/**
 * 노트 버전 기록(설계서 7.1절). 노트 ID 폴더마다 버전 하나가 gzip 파일 하나다.
 * 파일 이름: <시각>.<누가>.<내용 해시>.html.gz — 이름만 보고 시간순 정렬과 "마지막 버전과 같은가" 를 안다.
 * 그림이 있는 노트는 그때의 장면(scene.json)도 남긴다: 같은 이름의 .scenes.json 이 그림 ID → 장면 해시를 적고, 장면은 scenes/<해시>.json.gz 에 하나씩 둔다.
 * 앱과 MCP 가 함께 쓰므로 임시 이름으로 쓴 뒤 이름을 바꿔 넣는다. html.gz 를 마지막에 넣어, 그것이 있으면 나머지도 있다.
 * 같은 폴더의 own.html.gz 는 버전이 아니라 DevNote(앱·MCP)가 마지막으로 쓴 내용이다. 밖에서 바뀐 것을 가르고, 그때 덮인 내용을 살린다.
 */

/** 누가 만든 상태인가. 나 · AI · 외부 프로그램 · 되돌림 */
export type VersionAuthor = "user" | "ai" | "external" | "restore";

export interface NoteVersion {
  /** 파일 이름. 읽기·되돌리기에 그대로 넘긴다 */
  readonly id: string;
  /** ISO 시각 */
  readonly at: string;
  readonly author: VersionAuthor;
}

export const VERSION_KEEP_DAYS = 30;
/** 날짜와 관계없이 노트마다 남기는 최근 버전 수 */
export const VERSION_KEEP_LATEST = 10;

/** isRecent 가 보는 버전 수 */
const RECENT_CHECK = 5;

const AUTHORS: readonly VersionAuthor[] = ["user", "ai", "external", "restore"];
const NAME_PATTERN = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.(user|ai|external|restore)\.([0-9a-f]{12})\.html\.gz$/;
const NOTE_ID_FOLDER = /^n_[0-9a-f]{12}$/;
const OWN_FILE = "own.html.gz";
const IMAGE_REFERENCE = /data-img="(img_[0-9a-f]{12})"/g;
const SCENES_FOLDER = "scenes";
const MANIFEST_SUFFIX = ".scenes.json";
const VERSION_SUFFIX = ".html.gz";
/** 막 쓴 장면은 가리키는 버전이 아직 없어도 지우지 않는다(다른 프로세스가 버전을 남기는 중) */
const SCENE_GRACE_MS = 60 * 60 * 1000;

/** 그림 ID → 장면 글(scene.json 내용) */
export type SceneTexts = Readonly<Record<string, string>>;

/** <버전>.scenes.json. html 은 노트 내용만의 해시 */
interface SceneManifest {
  readonly html: string;
  readonly scenes: Readonly<Record<string, string>>;
}

function manifestName(versionId: string): string {
  return versionId.slice(0, -VERSION_SUFFIX.length) + MANIFEST_SUFFIX;
}

export function versionsFolder(layout: VaultLayout): string {
  return join(layout.root, ".devnote", "versions");
}

export function contentHash(html: string): string {
  return createHash("sha1").update(html).digest("hex").slice(0, 12);
}

/** "2026-12-04T14:20:00.123Z" ↔ "2026-12-04T14-20-00-123Z" */
function stampOf(at: string): string {
  return at.replace(/[:.]/g, "-");
}

function isoOf(stamp: string): string {
  return stamp.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3}Z)$/, "$1:$2:$3.$4");
}

interface ParsedName extends NoteVersion {
  readonly hash: string;
}

function parseName(name: string): ParsedName | null {
  const match = NAME_PATTERN.exec(name);
  if (match === null) return null;
  const author = match[2] as VersionAuthor;
  if (!AUTHORS.includes(author)) return null;
  return { id: name, at: isoOf(match[1] ?? ""), author, hash: match[3] ?? "" };
}

export interface VersionStore {
  /** 노트 내용과 그 노트가 가리키는 그림의 지금 장면을 남긴다. 마지막 버전과 다를 때만 남기고, 남겼으면 true */
  snapshot(noteId: string, html: string, author: VersionAuthor, at?: string): Promise<boolean>;
  /** 새것이 앞 */
  list(noteId: string): Promise<readonly NoteVersion[]>;
  /** 마지막 버전과 노트 내용도 그림의 장면도 같은가. 버전이 없으면 false */
  isLatest(noteId: string, html: string): Promise<boolean>;
  /** 마지막 버전의 ISO 시각. 없으면 null */
  latestAt(noteId: string): Promise<string | null>;
  /** DevNote 가 쓴 내용을 적어 둔다 */
  markOwn(noteId: string, html: string): Promise<void>;
  /** DevNote 가 마지막으로 쓴 내용. 없으면 null */
  ownContent(noteId: string): Promise<string | null>;
  /** 최근 몇 버전 안에 같은 노트 내용이 있나. 그림의 장면은 보지 않는다 */
  isRecent(noteId: string, html: string): Promise<boolean>;
  read(noteId: string, versionId: string): Promise<string>;
  /** 그 버전의 그림 장면. 장면을 남기지 않은 버전이면 빈 목록 */
  readScenes(noteId: string, versionId: string): Promise<SceneTexts>;
  /** 모든 노트의 모든 버전과 DevNote 가 마지막으로 쓴 내용. 안 쓰는 이미지를 가릴 때 읽는다 */
  allContents(): AsyncIterable<string>;
  /** 모든 버전이 가리키는 장면. 안 쓰는 넣은 그림을 가릴 때 읽는다 */
  allScenes(): AsyncIterable<{ readonly imageId: string; readonly text: string }>;
  /**
   * 30일 지난 버전을 지운다. keep(지금 있거나 휴지통에 있는 노트)의 노트는 최근 10개를 날짜와 관계없이 남긴다.
   * keep 에 없는 노트(읽지 못했거나 휴지통에서도 빠진 노트)는 그 10개도 30일이 지나면 지운다
   */
  prune(keep: ReadonlySet<string>, now?: Date): Promise<void>;
}

export function createVersionStore(layout: VaultLayout): VersionStore {
  const root = versionsFolder(layout);
  const folderOf = (noteId: string): string => {
    if (!NOTE_ID_FOLDER.test(noteId)) throw new Error(vaultText().notNoteId(noteId));
    return join(root, noteId);
  };

  async function parsedVersions(noteId: string): Promise<ParsedName[]> {
    let names: string[];
    try {
      names = await readdir(toLongPath(folderOf(noteId)));
    } catch {
      return [];
    }
    return names
      .map(parseName)
      .filter((parsed): parsed is ParsedName => parsed !== null)
      .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  }

  /** 노트가 가리키는 그림의 지금 장면. 읽지 못한 그림은 빠진다 */
  async function currentScenes(html: string): Promise<SceneTexts> {
    const ids = [...new Set(Array.from(html.matchAll(IMAGE_REFERENCE), (match) => match[1] ?? ""))].sort();
    const read = await Promise.all(ids.map(async (id) => [id, await readFile(toLongPath(assetFile(layout, id as ImageId, SCENE_FILE)), "utf8").catch(() => null)] as const));
    return Object.fromEntries(read.filter((entry): entry is readonly [string, string] => entry[1] !== null));
  }

  /** 노트 내용과 장면을 함께 셈한 해시. 그림이 없으면 노트 내용의 해시 그대로다 */
  function stateOf(html: string, scenes: SceneTexts): { readonly hash: string; readonly manifest: SceneManifest | null } {
    const entries = Object.entries(scenes).map(([id, text]) => [id, contentHash(text)] as const);
    if (entries.length === 0) return { hash: contentHash(html), manifest: null };
    return { hash: contentHash(html + "\n" + JSON.stringify(entries)), manifest: { html: contentHash(html), scenes: Object.fromEntries(entries) } };
  }

  async function readManifest(noteId: string, versionId: string): Promise<SceneManifest | null> {
    let text: string;
    try {
      text = await readFile(toLongPath(join(folderOf(noteId), manifestName(versionId))), "utf8");
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw cause;
    }
    return JSON.parse(text) as SceneManifest;
  }

  async function writeInto(folder: string, name: string, content: Uint8Array | string): Promise<void> {
    const temporary = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
    await writeFile(toLongPath(temporary), content);
    await renameWithRetry(temporary, join(folder, name));
  }

  const sceneFileName = (hash: string): string => `${hash}.json.gz`;

  async function readSceneText(noteId: string, hash: string): Promise<string> {
    return gunzipSync(await readFile(toLongPath(join(folderOf(noteId), SCENES_FOLDER, sceneFileName(hash))))).toString("utf8");
  }

  async function removeOldFile(path: string, before: number): Promise<void> {
    const modified = await stat(toLongPath(path)).then((info) => info.mtimeMs).catch(() => null);
    if (modified !== null && modified < before) await rm(toLongPath(path), { force: true });
  }

  /** 남은 버전이 가리키지 않는 장면과 버전 없는 장면 목록을 지운다 */
  async function pruneScenes(noteId: string, now: Date): Promise<void> {
    const folder = folderOf(noteId);
    const kept = await parsedVersions(noteId);
    const used = new Set<string>();
    for (const version of kept) for (const hash of Object.values((await readManifest(noteId, version.id))?.scenes ?? {})) used.add(sceneFileName(hash));
    const manifests = new Set(kept.map((version) => manifestName(version.id)));
    const before = now.getTime() - SCENE_GRACE_MS;
    for (const name of await readdir(toLongPath(folder))) {
      if (name.endsWith(MANIFEST_SUFFIX) && !manifests.has(name)) await removeOldFile(join(folder, name), before);
    }
    for (const name of await readdir(toLongPath(join(folder, SCENES_FOLDER))).catch(() => [] as string[])) {
      if (!used.has(name)) await removeOldFile(join(folder, SCENES_FOLDER, name), before);
    }
  }

  return {
    async snapshot(noteId, html, author, at = new Date().toISOString()) {
      const scenes = await currentScenes(html);
      const { hash, manifest } = stateOf(html, scenes);
      const latest = (await parsedVersions(noteId))[0];
      if (latest?.hash === hash) return false;
      const folder = folderOf(noteId);
      await mkdir(toLongPath(folder), { recursive: true });
      // 같은 밀리초에 두 번 남겨도 새것이 뒤에 오도록 앞 버전보다 이르지 않게 한다
      const stamp = stampOf(latest !== undefined && latest.at >= at ? new Date(Date.parse(latest.at) + 1).toISOString() : at);
      const name = `${stamp}.${author}.${hash}.html.gz`;
      if (manifest !== null) {
        await mkdir(toLongPath(join(folder, SCENES_FOLDER)), { recursive: true });
        // 이미 있는 장면도 다시 쓴다. 새로 쓴 때가 남아 정리가 건드리지 않는다
        for (const text of new Set(Object.values(scenes))) await writeInto(join(folder, SCENES_FOLDER), sceneFileName(contentHash(text)), gzipSync(Buffer.from(text, "utf8")));
        await writeInto(folder, manifestName(name), JSON.stringify(manifest));
      }
      await writeInto(folder, name, gzipSync(Buffer.from(html, "utf8")));
      return true;
    },

    async list(noteId) {
      return (await parsedVersions(noteId)).map(({ id, at, author }) => ({ id, at, author }));
    },

    async isLatest(noteId, html) {
      const latest = (await parsedVersions(noteId))[0];
      return latest !== undefined && latest.hash === stateOf(html, await currentScenes(html)).hash;
    },

    async isRecent(noteId, html) {
      const hash = contentHash(html);
      for (const version of (await parsedVersions(noteId)).slice(0, RECENT_CHECK)) {
        if (version.hash === hash || (await readManifest(noteId, version.id))?.html === hash) return true;
      }
      return false;
    },

    async latestAt(noteId) {
      return (await parsedVersions(noteId))[0]?.at ?? null;
    },

    async markOwn(noteId, html) {
      const folder = folderOf(noteId);
      await mkdir(toLongPath(folder), { recursive: true });
      await writeInto(folder, OWN_FILE, gzipSync(Buffer.from(html, "utf8")));
    },

    async ownContent(noteId) {
      try {
        return gunzipSync(await readFile(toLongPath(join(folderOf(noteId), OWN_FILE)))).toString("utf8");
      } catch {
        return null;
      }
    },

    async read(noteId, versionId) {
      if (parseName(versionId) === null) throw new Error(vaultText().notVersionName(versionId));
      return gunzipSync(await readFile(toLongPath(join(folderOf(noteId), versionId)))).toString("utf8");
    },

    async readScenes(noteId, versionId) {
      if (parseName(versionId) === null) throw new Error(vaultText().notVersionName(versionId));
      const manifest = await readManifest(noteId, versionId);
      return Object.fromEntries(await Promise.all(Object.entries(manifest?.scenes ?? {}).map(async ([imageId, hash]) => [imageId, await readSceneText(noteId, hash)] as const)));
    },

    async *allScenes() {
      for (const noteId of await readdir(toLongPath(root)).catch(() => [] as string[])) {
        if (!NOTE_ID_FOLDER.test(noteId)) continue;
        const seen = new Set<string>();
        for (const version of await parsedVersions(noteId)) {
          for (const [imageId, hash] of Object.entries((await readManifest(noteId, version.id))?.scenes ?? {})) {
            if (seen.has(imageId + hash)) continue;
            seen.add(imageId + hash);
            yield { imageId, text: await readSceneText(noteId, hash) };
          }
        }
      }
    },

    async *allContents() {
      let folders: string[];
      try {
        folders = await readdir(toLongPath(root));
      } catch {
        return;
      }
      for (const noteId of folders) {
        if (!NOTE_ID_FOLDER.test(noteId)) continue;
        for (const name of await readdir(toLongPath(join(root, noteId)))) {
          if (name !== OWN_FILE && parseName(name) === null) continue;
          yield gunzipSync(await readFile(toLongPath(join(root, noteId, name)))).toString("utf8");
        }
      }
    },

    async prune(keep, now = new Date()) {
      let folders: string[];
      try {
        folders = await readdir(toLongPath(root));
      } catch {
        return;
      }
      const cutoff = new Date(now.getTime() - VERSION_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
      for (const noteId of folders) {
        if (!NOTE_ID_FOLDER.test(noteId)) continue;
        const latestKept = keep.has(noteId) ? VERSION_KEEP_LATEST : 0;
        const versions = await parsedVersions(noteId);
        let left = versions.length;
        for (const [index, version] of versions.entries()) {
          if (index < latestKept || version.at >= cutoff) continue;
          await rm(toLongPath(join(root, noteId, version.id)), { force: true });
          await rm(toLongPath(join(root, noteId, manifestName(version.id))), { force: true });
          left -= 1;
        }
        if (left === 0 && !keep.has(noteId)) await removeTreeWithRetry(join(root, noteId));
        else await pruneScenes(noteId, now);
      }
    },
  };
}
