import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { CATEGORY_META_FILE, categoryDirectory, categoryMetaFile, isNoteFileName, type VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

/**
 * 카테고리 폴더에 함께 두는 메타.
 * 폴더명은 파일시스템 안전 문자로 정규화되므로 원래 표시명을 여기 보관한다.
 */
export interface CategoryMeta {
  /** 사용자가 보는 이름. 폴더명과 다를 수 있다. */
  readonly title: string;
  /** 자식 표시 순서. 폴더명과 노트 파일명이 섞여 들어간다. */
  readonly order: readonly string[];
}

export interface CategoryChildren {
  readonly categories: readonly string[];
  readonly notes: readonly string[];
}

function fallbackMeta(categoryPath: string): CategoryMeta {
  const segments = categoryPath.split("/").filter((segment) => "" !== segment);
  return { title: segments[segments.length - 1] ?? "", order: [] };
}

export async function readCategoryMeta(
  layout: VaultLayout,
  categoryPath: string,
): Promise<CategoryMeta> {
  try {
    const raw = await readFile(toLongPath(categoryMetaFile(layout, categoryPath)), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (null === parsed || "object" !== typeof parsed) return fallbackMeta(categoryPath);

    const record = parsed as Partial<Record<keyof CategoryMeta, unknown>>;
    const title = "string" === typeof record.title ? record.title : fallbackMeta(categoryPath).title;
    const order = Array.isArray(record.order)
      ? record.order.filter((entry): entry is string => "string" === typeof entry)
      : [];
    return { title, order };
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
  const body = `${JSON.stringify({ title: meta.title, order: meta.order }, null, 2)}\n`;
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
  await writeCategoryMeta(layout, categoryPath, { title, order: [] });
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
    return { categories: [], notes: [] };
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
  };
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
