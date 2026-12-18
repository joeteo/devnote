import { readDocumentMeta } from "@shared/schema/index.js";
import { joinCategoryPath, splitCategoryPath, type NoteId } from "@shared/vault-model/index.js";
import { listCategoryChildren, readCategoryMeta } from "./category-store.js";
import { segmentOfNoteFileName, type VaultLayout } from "./layout.js";
import { readNoteHtml } from "./note-store.js";
import { vaultText } from "./messages/index.js";

export interface TreeNote {
  readonly kind: "note";
  readonly id: NoteId;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
  readonly created: string | null;
  readonly updated: string | null;
  /** 가로 페이지 노트만 있다(세로가 기본) */
  readonly page?: "landscape";
  /** 페이지 구분 표시를 켠 노트만 있다 */
  readonly pageView?: true;
  /** 자기에게 켠 "AI에게 숨기기" 만 있다. 위 폴더 때문에 숨은 것은 적지 않는다 */
  readonly aiHidden?: true;
}

export interface TreeCategory {
  readonly kind: "category";
  /** 루트는 빈 문자열이다. */
  readonly path: string;
  readonly title: string;
  readonly depth: number;
  readonly children: readonly TreeEntry[];
  /** 하위 카테고리까지 합친 노트 수. 폴더 노트는 세지 않는다. */
  readonly noteCount: number;
  /** 폴더 노트(설계서 8.3절)의 노트 ID. 그 노트가 이 폴더 안에 실제로 있을 때만 */
  readonly introNoteId: NoteId | null;
  /** 자기에게 켠 "AI에게 숨기기" 만 있다 */
  readonly aiHidden?: true;
}

export type TreeEntry = TreeCategory | TreeNote;

/**
 * Vault 를 통째로 읽어 트리를 만든다.
 * 노트 메타를 얻으려면 파일을 열어야 하므로 노트 수에 비례해 느려진다.
 * M4 의 검색 인덱스가 생기면 그쪽을 캐시로 쓴다.
 */
export async function buildTree(layout: VaultLayout): Promise<TreeCategory> {
  return buildCategory(layout, "", 0);
}

async function buildCategory(
  layout: VaultLayout,
  categoryPath: string,
  depth: number,
): Promise<TreeCategory> {
  const [meta, children] = await Promise.all([
    readCategoryMeta(layout, categoryPath),
    listCategoryChildren(layout, categoryPath),
  ]);

  // 폴더와 노트를 정한 순서대로 섞어 둔다
  const built = await Promise.all(
    children.entries.map((entry) =>
      entry.kind === "category"
        ? buildCategory(layout, appendSegment(categoryPath, entry.name), depth + 1)
        : buildNote(layout, categoryPath, entry.name),
    ),
  );
  const ordered = built.filter((child): child is TreeEntry => child !== null);
  const subCategories = ordered.filter((child): child is TreeCategory => child.kind === "category");
  const presentNotes = ordered.filter((child): child is TreeNote => child.kind === "note");

  const introNoteId = meta.intro !== null && presentNotes.some((note) => note.id === meta.intro) ? (meta.intro as NoteId) : null;
  const noteCount =
    presentNotes.length -
    (introNoteId === null ? 0 : 1) +
    subCategories.reduce((total, category) => total + category.noteCount, 0);

  return {
    kind: "category",
    path: categoryPath,
    title: categoryPath === "" ? vaultText().rootFolderTitle : meta.title,
    depth,
    children: ordered,
    noteCount,
    introNoteId: categoryPath === "" ? null : introNoteId,
    ...(categoryPath !== "" && meta.aiHidden ? { aiHidden: true as const } : {}),
  };
}

async function buildNote(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
): Promise<TreeNote | null> {
  let html: string;
  try {
    html = await readNoteHtml(layout, categoryPath, fileName);
  } catch {
    return null;
  }

  const meta = readDocumentMeta(html);
  if (meta === null) return null;

  return {
    kind: "note",
    id: meta.id as NoteId,
    title: meta.title === "" ? segmentOfNoteFileName(fileName) : meta.title,
    categoryPath,
    fileName,
    created: meta.created,
    updated: meta.updated,
    ...(meta.page === "landscape" ? { page: "landscape" as const } : {}),
    ...(meta.pageView ? { pageView: true as const } : {}),
    ...(meta.aiHidden ? { aiHidden: true as const } : {}),
  };
}

function appendSegment(categoryPath: string, segment: string): string {
  return joinCategoryPath([...splitCategoryPath(categoryPath), segment]);
}

/** 트리를 훑어 노트 ID 로 위치를 찾는 표를 만든다. note:// 링크 해석에 쓴다. */
export function indexNotesById(root: TreeCategory): ReadonlyMap<NoteId, TreeNote> {
  const index = new Map<NoteId, TreeNote>();

  const walk = (category: TreeCategory): void => {
    for (const child of category.children) {
      if (child.kind === "category") walk(child);
      else index.set(child.id, child);
    }
  };

  walk(root);
  return index;
}

/** 카테고리 경로를 표시명 배열로 바꾼다. 브레드크럼에 쓴다. */
export function breadcrumbOf(root: TreeCategory, categoryPath: string): readonly TreeCategory[] {
  const segments = splitCategoryPath(categoryPath);
  const trail: TreeCategory[] = [];

  let current = root;
  let accumulated = "";
  for (const segment of segments) {
    accumulated = appendSegment(accumulated, segment);
    const next = current.children.find(
      (child): child is TreeCategory =>
        child.kind === "category" && child.path === accumulated,
    );
    if (next === undefined) break;
    trail.push(next);
    current = next;
  }
  return trail;
}
