import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rebaseCategoryPath } from "@shared/vault-model/index.js";
import { writeAtomically } from "./atomic-write.js";
import { removeTreeWithRetry, renameWithRetry } from "./fs-retry.js";
import type { ChangeAuthor } from "./change-author.js";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";
import { vaultText } from "./messages/index.js";

/**
 * 앱의 휴지통(설계서 7.3절). 지운 노트·폴더를 원래 자리 정보와 함께 30일 둔다.
 * .devnote/trash/<항목 ID>/entry.json 과 content/<이름>(지운 파일이나 폴더 그대로).
 * 여기는 파일만 옮긴다. 순서 목록·워처·검색 알림은 Vault 세션이 맡는다.
 */


export const TRASH_KEEP_DAYS = 30;

export interface TrashEntry {
  readonly id: string;
  readonly kind: "note" | "folder";
  /** 노트 제목이나 폴더 이름 */
  readonly title: string;
  /** 지우기 전 부모 폴더 경로. 맨 위는 "" */
  readonly parentPath: string;
  /** 노트 파일명이나 폴더 이름(경로 마지막 조각) */
  readonly name: string;
  /** 부모 폴더 순서 목록(order)에서의 자리. 순서를 정하지 않았던 폴더면 null */
  readonly orderIndex: number | null;
  /** 폴더 노트였는가 */
  readonly wasIntro: boolean;
  /** ISO 시각 */
  readonly deletedAt: string;
  readonly author: ChangeAuthor;
  /** 안에 든 노트 ID. 지운 노트의 버전 기록을 휴지통에 있는 동안 남기는 데 쓴다 */
  readonly noteIds: readonly string[];
  /** AI 에게 숨긴 것이거나 안에 숨긴 것이 있다. AI 의 휴지통 목록에서 뺀다 */
  readonly aiHidden?: true;
}

export type NewTrashEntry = Omit<TrashEntry, "id">;

const ENTRY_FILE = "entry.json";
const CONTENT_FOLDER = "content";
const ENTRY_ID = /^t_[0-9a-zA-Z-]+$/;

export function trashFolder(layout: VaultLayout): string {
  return join(layout.root, ".devnote", "trash");
}

function entryFolder(layout: VaultLayout, id: string): string {
  if (!ENTRY_ID.test(id)) throw new Error(vaultText().notTrashEntry(id));
  return join(trashFolder(layout), id);
}

/** 휴지통 안에 든 그 항목의 파일이나 폴더 */
export function trashedContentOf(layout: VaultLayout, entry: TrashEntry): string {
  return join(entryFolder(layout, entry.id), CONTENT_FOLDER, entry.name);
}

function isEntry(value: unknown): value is TrashEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry["id"] === "string" &&
    (entry["kind"] === "note" || entry["kind"] === "folder") &&
    typeof entry["title"] === "string" &&
    typeof entry["parentPath"] === "string" &&
    typeof entry["name"] === "string" &&
    typeof entry["deletedAt"] === "string" &&
    Array.isArray(entry["noteIds"])
  );
}

/** source(파일이나 폴더)를 휴지통으로 옮긴다. 항목 정보를 먼저 써서, 옮기다 멈춰도 내용이 길을 잃지 않게 한다 */
export async function moveToTrash(layout: VaultLayout, source: string, fields: NewTrashEntry): Promise<TrashEntry> {
  const id = `t_${fields.deletedAt.replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}`;
  const entry: TrashEntry = { id, ...fields };
  const folder = entryFolder(layout, id);
  await mkdir(toLongPath(join(folder, CONTENT_FOLDER)), { recursive: true });
  const temporary = join(folder, `.${ENTRY_FILE}.tmp`);
  await writeFile(toLongPath(temporary), JSON.stringify(entry, null, 2), "utf8");
  await rename(toLongPath(temporary), toLongPath(join(folder, ENTRY_FILE)));
  try {
    await renameWithRetry(source, trashedContentOf(layout, entry));
  } catch (cause) {
    await removeTreeWithRetry(folder);
    throw cause;
  }
  return entry;
}

/** 새것이 앞. 읽지 못하는 항목은 건너뛴다 */
export async function listTrash(layout: VaultLayout): Promise<readonly TrashEntry[]> {
  let names: string[];
  try {
    names = await readdir(toLongPath(trashFolder(layout)));
  } catch {
    return [];
  }
  const entries: TrashEntry[] = [];
  for (const name of names) {
    if (!ENTRY_ID.test(name)) continue;
    try {
      const parsed: unknown = JSON.parse(await readFile(toLongPath(join(trashFolder(layout), name, ENTRY_FILE)), "utf8"));
      if (isEntry(parsed) && parsed.id === name) entries.push(parsed);
    } catch {
      // 쓰다 멈춘 항목
    }
  }
  return entries.sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : a.deletedAt > b.deletedAt ? -1 : 0));
}

export async function trashEntry(layout: VaultLayout, id: string): Promise<TrashEntry> {
  const found = (await listTrash(layout)).find((entry) => entry.id === id);
  if (found === undefined) throw new Error(vaultText().trashEntryMissing);
  return found;
}

/** 폴더 from 의 이름이 to 로 바뀌면 거기서 지운 항목이 돌아갈 자리도 바꾼다. 고치지 못한 항목은 되살릴 때 맨 위로 간다 */
export async function rebaseTrashParents(layout: VaultLayout, from: string, to: string): Promise<void> {
  const moved = (await listTrash(layout))
    .map((entry) => ({ entry, parentPath: rebaseCategoryPath(entry.parentPath, from, to) }))
    .filter(({ entry, parentPath }) => parentPath !== entry.parentPath);
  await Promise.allSettled(
    moved.map(({ entry, parentPath }) => writeAtomically(join(entryFolder(layout, entry.id), ENTRY_FILE), JSON.stringify({ ...entry, parentPath }, null, 2))),
  );
}

/** 휴지통에서 target 으로 꺼내고 항목을 지운다 */
export async function takeFromTrash(layout: VaultLayout, entry: TrashEntry, target: string): Promise<void> {
  await renameWithRetry(trashedContentOf(layout, entry), target);
  await removeTreeWithRetry(entryFolder(layout, entry.id));
}

/** 항목을 영구히 지운다 */
export async function removeFromTrash(layout: VaultLayout, id: string): Promise<void> {
  await removeTreeWithRetry(entryFolder(layout, id));
}

/** 보관 기간이 지난 항목 */
export async function expiredTrash(layout: VaultLayout, now = new Date()): Promise<readonly TrashEntry[]> {
  const cutoff = new Date(now.getTime() - TRASH_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  return (await listTrash(layout)).filter((entry) => entry.deletedAt < cutoff);
}
