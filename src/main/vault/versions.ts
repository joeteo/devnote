import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { VaultLayout } from "./layout.js";
import { removeTreeWithRetry } from "./fs-retry.js";
import { toLongPath } from "./path-guard.js";
import { vaultText } from "./messages/index.js";

/**
 * 노트 버전 기록(설계서 7.1절). 노트 ID 폴더마다 버전 하나가 gzip 파일 하나다.
 * 파일 이름: <시각>.<누가>.<내용 해시>.html.gz — 이름만 보고 시간순 정렬과 "마지막 버전과 같은가" 를 안다.
 * 앱과 MCP 가 함께 쓰므로 임시 이름으로 쓴 뒤 이름을 바꿔 넣는다.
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
  /** 마지막 버전과 내용이 다를 때만 남긴다. 남겼으면 true */
  snapshot(noteId: string, html: string, author: VersionAuthor, at?: string): Promise<boolean>;
  /** 새것이 앞 */
  list(noteId: string): Promise<readonly NoteVersion[]>;
  /** 마지막 버전과 같은 내용인가. 버전이 없으면 false */
  isLatest(noteId: string, html: string): Promise<boolean>;
  /** 마지막 버전의 ISO 시각. 없으면 null */
  latestAt(noteId: string): Promise<string | null>;
  /** DevNote 가 쓴 내용을 적어 둔다 */
  markOwn(noteId: string, html: string): Promise<void>;
  /** DevNote 가 마지막으로 쓴 내용. 없으면 null */
  ownContent(noteId: string): Promise<string | null>;
  /** 최근 몇 버전 안에 같은 내용이 있나 */
  isRecent(noteId: string, html: string): Promise<boolean>;
  read(noteId: string, versionId: string): Promise<string>;
  /** 모든 노트의 모든 버전과 DevNote 가 마지막으로 쓴 내용. 안 쓰는 이미지를 가릴 때 읽는다 */
  allContents(): AsyncIterable<string>;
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

  return {
    async snapshot(noteId, html, author, at = new Date().toISOString()) {
      const hash = contentHash(html);
      const latest = (await parsedVersions(noteId))[0];
      if (latest?.hash === hash) return false;
      const folder = folderOf(noteId);
      await mkdir(toLongPath(folder), { recursive: true });
      // 같은 밀리초에 두 번 남겨도 새것이 뒤에 오도록 앞 버전보다 이르지 않게 한다
      const stamp = stampOf(latest !== undefined && latest.at >= at ? new Date(Date.parse(latest.at) + 1).toISOString() : at);
      const name = `${stamp}.${author}.${hash}.html.gz`;
      const temporary = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
      await writeFile(toLongPath(temporary), gzipSync(Buffer.from(html, "utf8")));
      await rename(toLongPath(temporary), toLongPath(join(folder, name)));
      return true;
    },

    async list(noteId) {
      return (await parsedVersions(noteId)).map(({ id, at, author }) => ({ id, at, author }));
    },

    async isLatest(noteId, html) {
      return (await parsedVersions(noteId))[0]?.hash === contentHash(html);
    },

    async isRecent(noteId, html) {
      const hash = contentHash(html);
      return (await parsedVersions(noteId)).slice(0, RECENT_CHECK).some((version) => version.hash === hash);
    },

    async latestAt(noteId) {
      return (await parsedVersions(noteId))[0]?.at ?? null;
    },

    async markOwn(noteId, html) {
      const folder = folderOf(noteId);
      await mkdir(toLongPath(folder), { recursive: true });
      const temporary = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
      await writeFile(toLongPath(temporary), gzipSync(Buffer.from(html, "utf8")));
      await rename(toLongPath(temporary), toLongPath(join(folder, OWN_FILE)));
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
          left -= 1;
        }
        if (left === 0 && !keep.has(noteId)) await removeTreeWithRetry(join(root, noteId));
      }
    },
  };
}
