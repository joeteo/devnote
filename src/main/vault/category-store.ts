import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { joinCategoryPath, splitCategoryPath, toSafeSegment } from "@shared/vault-model/index.js";
import { CATEGORY_META_FILE, categoryDirectory, categoryMetaFile, isNoteFileName, type VaultLayout } from "./layout.js";
import { reportPathLength, toLongPath, type PathLengthReport } from "./path-guard.js";
import { renameWithRetry } from "./fs-retry.js";
import type { TrashItem } from "./trash.js";

/**
 * 카테고리 폴더에 함께 두는 메타.
 * 폴더명은 파일시스템 안전 문자로 정규화되므로 원래 표시명을 여기 보관한다.
 */
export interface CategoryMeta {
  /** 사용자가 보는 이름. 폴더명과 다를 수 있다. */
  readonly title: string;
  /** 자식 표시 순서. 폴더명과 노트 파일명이 섞여 들어간다(Notion 처럼 폴더와 노트를 섞어 둔다). */
  readonly order: readonly string[];
  /** 폴더 노트(설계서 8.3절)의 노트 ID. 없으면 null */
  readonly intro: string | null;
}

export interface CategoryChildEntry {
  readonly kind: "category" | "note";
  /** 폴더명 또는 노트 파일명 */
  readonly name: string;
}

export interface CategoryChildren {
  readonly categories: readonly string[];
  readonly notes: readonly string[];
  /** 폴더와 노트를 합친 보이는 순서. 정한 순서가 먼저, 나머지는 폴더 먼저 이름순 */
  readonly entries: readonly CategoryChildEntry[];
}

function fallbackMeta(categoryPath: string): CategoryMeta {
  const segments = categoryPath.split("/").filter((segment) => segment !== "");
  return { title: segments[segments.length - 1] ?? "", order: [], intro: null };
}

export async function readCategoryMeta(
  layout: VaultLayout,
  categoryPath: string,
): Promise<CategoryMeta> {
  try {
    const raw = await readFile(toLongPath(categoryMetaFile(layout, categoryPath)), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return fallbackMeta(categoryPath);

    const record = parsed as Partial<Record<keyof CategoryMeta, unknown>>;
    const title = typeof record.title === "string" ? record.title : fallbackMeta(categoryPath).title;
    const order = Array.isArray(record.order)
      ? record.order.filter((entry): entry is string => typeof entry === "string")
      : [];
    const intro = typeof record.intro === "string" && record.intro !== "" ? record.intro : null;
    return { title, order, intro };
  } catch {
    return fallbackMeta(categoryPath);
  }
}

export async function writeCategoryMeta(
  layout: VaultLayout,
  categoryPath: string,
  meta: CategoryMeta,
): Promise<void> {
  const directory = categoryDirectory(layout, categoryPath);
  await mkdir(toLongPath(directory), { recursive: true });
  const fields = meta.intro === null ? { title: meta.title, order: meta.order } : { title: meta.title, order: meta.order, intro: meta.intro };
  const body = `${JSON.stringify(fields, null, 2)}\n`;
  await writeFile(toLongPath(categoryMetaFile(layout, categoryPath)), body, "utf8");
}

/** 폴더와 메타를 만든다. 이미 있으면 메타를 건드리지 않는다. */
export async function ensureCategory(
  layout: VaultLayout,
  categoryPath: string,
  title: string,
): Promise<void> {
  const directory = categoryDirectory(layout, categoryPath);
  await mkdir(toLongPath(directory), { recursive: true });

  const entries = await readdir(toLongPath(directory));
  if (entries.includes(CATEGORY_META_FILE)) return;
  await writeCategoryMeta(layout, categoryPath, { title, order: [], intro: null });
}

/** 폴더를 읽어 하위 카테고리와 노트 파일을 나눈다. 메타의 순서를 따른다. */
export async function listCategoryChildren(
  layout: VaultLayout,
  categoryPath: string,
): Promise<CategoryChildren> {
  const directory = categoryDirectory(layout, categoryPath);

  let entries;
  try {
    entries = await readdir(toLongPath(directory), { withFileTypes: true });
  } catch {
    return { categories: [], notes: [], entries: [] };
  }

  const categories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const notes = entries
    .filter((entry) => entry.isFile() && isNoteFileName(entry.name))
    .map((entry) => entry.name);

  const meta = await readCategoryMeta(layout, categoryPath);
  return {
    categories: sortByOrder(categories, meta.order),
    notes: sortByOrder(notes, meta.order),
    entries: mergedOrder(categories, notes, meta.order),
  };
}

/** 정한 순서에 든 것을 먼저(폴더·노트가 섞인다), 나머지는 폴더 먼저 이름순으로 뒤에 붙인다 */
function mergedOrder(categories: readonly string[], notes: readonly string[], order: readonly string[]): readonly CategoryChildEntry[] {
  const ranked = new Map(order.map((name, index) => [name, index]));
  const all: CategoryChildEntry[] = [
    ...categories.map((name) => ({ kind: "category" as const, name })),
    ...notes.map((name) => ({ kind: "note" as const, name })),
  ];
  const known = all.filter((entry) => ranked.has(entry.name)).sort((a, b) => (ranked.get(a.name) ?? 0) - (ranked.get(b.name) ?? 0));
  const unknown = all
    .filter((entry) => !ranked.has(entry.name))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "ko") : a.kind === "category" ? -1 : 1));
  return [...known, ...unknown];
}

/** 메타에 적힌 순서를 먼저, 나머지는 이름순으로 뒤에 붙인다. */
function sortByOrder(names: readonly string[], order: readonly string[]): readonly string[] {
  const ranked = new Map(order.map((name, index) => [name, index]));
  const known = names.filter((name) => ranked.has(name));
  const unknown = names.filter((name) => !ranked.has(name));

  known.sort((left, right) => (ranked.get(left) ?? 0) - (ranked.get(right) ?? 0));
  unknown.sort((left, right) => left.localeCompare(right, "ko"));
  return [...known, ...unknown];
}

export function parentCategoryPath(categoryPath: string): string {
  return joinCategoryPath(splitCategoryPath(categoryPath).slice(0, -1));
}

/** 같은 부모 아래에서 겹치지 않는 폴더명을 만든다. */
export async function uniqueCategorySegment(
  layout: VaultLayout,
  parentPath: string,
  title: string,
): Promise<string> {
  const base = toSafeSegment(title);
  const children = await listCategoryChildren(layout, parentPath);
  const taken = new Set(children.categories.map((name) => name.toLowerCase()));

  let candidate = base;
  let suffix = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export interface CategoryEntries {
  readonly files: readonly string[];
  readonly directories: readonly string[];
}

/** 폴더 아래 모든 파일과 폴더(자기 자신 포함)의 절대 경로. */
export async function entriesUnder(directory: string): Promise<CategoryEntries> {
  const files: string[] = [];
  const directories: string[] = [];

  const walk = async (current: string): Promise<void> => {
    directories.push(current);
    const entries = await readdir(toLongPath(current), { withFileTypes: true });
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else files.push(path);
    }
  };

  await walk(directory);
  return { files, directories };
}

/** 폴더 아래에서 가장 긴 파일 경로의 길이 보고. 파일이 없으면 메타 파일 자리를 본다. */
export function longestPathReport(directory: string, files: readonly string[]): PathLengthReport {
  const longest = files.reduce(
    (best, path) => (path.length > best.length ? path : best),
    join(directory, CATEGORY_META_FILE),
  );
  return reportPathLength(longest);
}

export interface MoveCategoryOutcome {
  readonly path: string;
  readonly pathReport: PathLengthReport;
}

/**
 * 카테고리를 다른 부모 아래로 옮긴다. 하위 카테고리와 노트가 함께 간다.
 * 자기 자신이나 자기 하위로는 옮길 수 없다.
 */
export async function moveCategory(
  layout: VaultLayout,
  categoryPath: string,
  toParentPath: string,
): Promise<MoveCategoryOutcome> {
  if (toParentPath === categoryPath || toParentPath.startsWith(`${categoryPath}/`)) {
    throw new Error("폴더를 자기 자신이나 하위 폴더로 옮길 수 없습니다");
  }

  const source = categoryDirectory(layout, categoryPath);
  if (parentCategoryPath(categoryPath) === toParentPath) {
    const { files } = await entriesUnder(source);
    return { path: categoryPath, pathReport: longestPathReport(source, files) };
  }

  const segments = splitCategoryPath(categoryPath);
  const name = segments[segments.length - 1] ?? "";
  const segment = await uniqueCategorySegment(layout, toParentPath, name);
  const path = joinCategoryPath([...splitCategoryPath(toParentPath), segment]);

  const target = categoryDirectory(layout, path);
  await mkdir(toLongPath(categoryDirectory(layout, toParentPath)), { recursive: true });
  await renameWithRetry(source, target);

  const { files } = await entriesUnder(target);
  return { path, pathReport: longestPathReport(target, files) };
}

/** 카테고리 폴더를 통째로 휴지통으로 보낸다. */
export async function trashCategory(layout: VaultLayout, categoryPath: string, trash: TrashItem): Promise<void> {
  if (splitCategoryPath(categoryPath).length === 0) throw new Error("최상위는 지울 수 없습니다");
  // 휴지통은 OS 셸이 받는다. 셸(Electron 45 의 shell.trashItem)은 \\?\ 긴 경로를 읽지 못하므로 보통 경로를 넘긴다
  await trash(categoryDirectory(layout, categoryPath));
}
