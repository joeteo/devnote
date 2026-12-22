import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { rebaseCategoryPath } from "@shared/vault-model/paths.js";
import { treeText } from "./messages/index.js";

/** 트리 항목을 가리키는 키. 카테고리와 노트가 겹치지 않는다. */
export type TreeKey = string;

export function categoryKey(path: string): TreeKey {
  return `category:${path}`;
}

export function noteKey(categoryPath: string, fileName: string): TreeKey {
  return `note:${categoryPath}/${fileName}`;
}

export function keyOf(node: TreeNode): TreeKey {
  return node.kind === "category" ? categoryKey(node.path) : noteKey(node.categoryPath, node.fileName);
}

/** 이름을 입력받는 중인 항목. 새 카테고리와 이름 바꾸기가 같은 입력 칸을 쓴다. 새 노트는 편집기 제목 칸에서 이름을 받는다. */
export type TreeEditing =
  | { readonly kind: "createCategory"; readonly parentPath: string }
  | { readonly kind: "rename"; readonly key: TreeKey };

export type TreeRow =
  | { readonly type: "node"; readonly key: TreeKey; readonly node: TreeNode; readonly level: number }
  | {
      readonly type: "draft";
      readonly key: TreeKey;
      readonly parentPath: string;
      readonly level: number;
    };

export const DRAFT_KEY: TreeKey = "draft";

/**
 * 펼쳐진 카테고리만 따라 내려가며 화면에 보일 행을 순서대로 만든다.
 * 루트는 행으로 나오지 않는다. 루트의 자식이 0 레벨이다.
 * 새로 만드는 중이면 입력 행을 폴더가 생길 자리, 부모의 마지막 줄(펼친 하위 내용 뒤)에 끼운다.
 */
export function buildRows(
  root: TreeCategoryNode,
  expanded: ReadonlySet<string>,
  editing: TreeEditing | null,
): readonly TreeRow[] {
  const draft = editing !== null && editing.kind === "createCategory" ? { parentPath: editing.parentPath } : null;

  const rows: TreeRow[] = [];

  const walk = (category: TreeCategoryNode, level: number): void => {
    for (const child of category.children) {
      // 폴더 노트는 폴더 줄이 대신한다
      if (child.kind === "note" && child.id === category.introNoteId) continue;
      rows.push({ type: "node", key: keyOf(child), node: child, level });
      if (child.kind === "category" && expanded.has(child.path)) walk(child, level + 1);
    }
    if (draft !== null && draft.parentPath === category.path) {
      rows.push({ type: "draft", key: DRAFT_KEY, parentPath: draft.parentPath, level });
    }
  };

  walk(root, 0);
  return rows;
}

export function indexByKey(root: TreeCategoryNode): ReadonlyMap<TreeKey, TreeNode> {
  const index = new Map<TreeKey, TreeNode>();

  const walk = (category: TreeCategoryNode): void => {
    index.set(keyOf(category), category);
    for (const child of category.children) {
      if (child.kind === "category") walk(child);
      else index.set(keyOf(child), child);
    }
  };

  walk(root);
  return index;
}

export function findNoteById(index: ReadonlyMap<TreeKey, TreeNode>, noteId: string): TreeNoteNode | null {
  for (const node of index.values()) {
    if (node.kind === "note" && node.id === noteId) return node;
  }
  return null;
}

/** 폴더 옆 숫자의 설명. 숫자는 읽을거리(노트)만 하위 폴더까지 센다. 폴더·폴더 노트는 세지 않는다 */
export function noteCountTitle(count: number): string {
  return treeText().noteCountTitle(count);
}

/** 이 노트가 폴더 노트이면 그 폴더 */
export function folderOfIntro(index: ReadonlyMap<TreeKey, TreeNode>, note: TreeNoteNode): TreeCategoryNode | null {
  const folder = index.get(categoryKey(note.categoryPath));
  return folder?.kind === "category" && folder.introNoteId === note.id ? folder : null;
}

/** 폴더 노트를 그 폴더 안에서 찾는다 */
export function introNoteOf(category: TreeCategoryNode): TreeNoteNode | null {
  if (category.introNoteId === null) return null;
  return category.children.find((child): child is TreeNoteNode => child.kind === "note" && child.id === category.introNoteId) ?? null;
}

/** 트리에서 그 줄에 왔을 때 본문에 보일 노트. 폴더면 폴더 노트이고, 없으면 null */
export function noteShownBy(node: TreeNode): TreeNoteNode | null {
  return node.kind === "note" ? node : introNoteOf(node);
}

/** 노트면 그 노트가 든 카테고리, 카테고리면 자기 자신. 새 노트를 만들 위치다. */
export function containingCategoryPath(node: TreeNode): string {
  return node.kind === "category" ? node.path : node.categoryPath;
}

/** 노트가 든 카테고리까지의 경로. 브레드크럼에 쓴다. 루트는 넣지 않는다. */
export function categoryTrail(
  index: ReadonlyMap<TreeKey, TreeNode>,
  categoryPath: string,
): readonly TreeCategoryNode[] {
  return ancestorPaths(categoryPath)
    .map((path) => index.get(categoryKey(path)))
    .filter((node): node is TreeCategoryNode => node !== undefined && node.kind === "category");
}

/** "a/b/c" → ["a", "a/b", "a/b/c"]. 그 경로를 드러내려면 펼쳐야 하는 카테고리들이다. */
export function ancestorPaths(categoryPath: string): readonly string[] {
  const segments = categoryPath.split("/").filter((segment) => segment !== "");
  return segments.map((_, index) => segments.slice(0, index + 1).join("/"));
}

export function parentPathOf(categoryPath: string): string {
  const segments = categoryPath.split("/").filter((segment) => segment !== "");
  return segments.slice(0, -1).join("/");
}

/** 화면에 보이는 행 중 가장 깊은 레벨. 가로 스크롤 폭을 정한다. */
export function deepestLevel(rows: readonly TreeRow[]): number {
  return rows.reduce((deepest, row) => Math.max(deepest, row.level), 0);
}

/** 경로가 그 카테고리 자신이거나 그 아래에 있는가. 루트("")는 모든 경로를 품는다. */
export function isWithin(path: string, categoryPath: string): boolean {
  return categoryPath === "" || path === categoryPath || path.startsWith(`${categoryPath}/`);
}

/** 폴더 from 의 경로가 to 로 바뀐 뒤의 트리 키. from 밖의 항목은 그대로다 */
export function rebaseKey(key: TreeKey, from: string, to: string): TreeKey {
  const at = key.indexOf(":") + 1;
  return key.slice(0, at) + rebaseCategoryPath(key.slice(at), from, to);
}

/** 옮기거나 지울 항목. 카테고리를 옮기면 그 안의 것도 함께 간다. */
export interface TreeItems {
  readonly notes: readonly TreeNoteNode[];
  readonly categories: readonly TreeCategoryNode[];
}

export const NO_ITEMS: TreeItems = { notes: [], categories: [] };

export function itemCount(items: TreeItems): number {
  return items.notes.length + items.categories.length;
}

/**
 * 선택된 항목 중 가장 바깥 것만 남긴다. 선택된 카테고리 안에 든 노트와 하위 카테고리는
 * 그 카테고리와 함께 움직이므로 따로 다루지 않는다. 루트는 넣지 않는다.
 */
export function outermostItems(index: ReadonlyMap<TreeKey, TreeNode>, keys: Iterable<TreeKey>): TreeItems {
  const nodes = [...new Set(keys)]
    .map((key) => index.get(key))
    .filter((node): node is TreeNode => node !== undefined && !(node.kind === "category" && node.path === ""));
  const categoryPaths = nodes.filter((node) => node.kind === "category").map((node) => node.path);

  const coveredBy = (path: string, self: string | null): boolean =>
    categoryPaths.some((ancestor) => ancestor !== self && isWithin(path, ancestor));

  return {
    notes: nodes.filter((node): node is TreeNoteNode => node.kind === "note" && !coveredBy(node.categoryPath, null)),
    categories: nodes.filter(
      (node): node is TreeCategoryNode => node.kind === "category" && !coveredBy(node.path, node.path),
    ),
  };
}

/**
 * 끌어다 놓을 항목. 끈 항목이 선택에 들어 있으면 선택 전부를, 아니면 끈 항목 하나만 옮긴다.
 * 이미 대상 카테고리 바로 아래 있는 것과, 대상이 자기 자신이나 자기 하위인 카테고리는 뺀다.
 */
export function itemsToMove(
  index: ReadonlyMap<TreeKey, TreeNode>,
  selectedKeys: ReadonlySet<TreeKey>,
  draggedKey: TreeKey,
  targetPath: string,
): TreeItems {
  const keys = selectedKeys.has(draggedKey) ? selectedKeys : [draggedKey];
  const items = outermostItems(index, keys);
  return {
    notes: items.notes.filter((note) => note.categoryPath !== targetPath),
    categories: items.categories.filter(
      (category) => parentPathOf(category.path) !== targetPath && !isWithin(targetPath, category.path),
    ),
  };
}

/** 위 폴더가 "AI에게 숨기기" 라 숨은 항목인가. 자기에게 켠 것은 보지 않는다 */
export function isHiddenByFolder(index: ReadonlyMap<TreeKey, TreeNode>, node: TreeNode): boolean {
  const parentPath = node.kind === "category" ? parentPathOf(node.path) : node.categoryPath;
  return categoryTrail(index, parentPath).some((folder) => folder.aiHidden === true);
}

/** 카테고리 아래 모든 노트. 하위 카테고리까지 내려간다. */
export function notesUnder(category: TreeCategoryNode): readonly TreeNoteNode[] {
  return category.children.flatMap((child) => (child.kind === "note" ? [child] : notesUnder(child)));
}

/** 펼쳐진 폴더가 화면에 하나라도 있는지. 접힌 폴더 안에 기억된 펼침은 세지 않는다 */
export function hasOpenFolder(root: TreeCategoryNode, expanded: ReadonlySet<string>): boolean {
  return root.children.some((child) => child.kind === "category" && expanded.has(child.path));
}

/** 하위까지 모든 폴더의 경로. 맨 위는 빼고 */
export function folderPathsUnder(category: TreeCategoryNode): readonly string[] {
  return category.children.flatMap((child) => (child.kind === "category" ? [child.path, ...folderPathsUnder(child)] : []));
}
