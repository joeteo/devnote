import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";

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

/** 이름을 입력받는 중인 항목. 새로 만들기와 이름 바꾸기가 같은 입력 칸을 쓴다. */
export type TreeEditing =
  | { readonly kind: "createNote"; readonly parentPath: string }
  | { readonly kind: "createCategory"; readonly parentPath: string }
  | { readonly kind: "rename"; readonly key: TreeKey };

export type TreeRow =
  | { readonly type: "node"; readonly key: TreeKey; readonly node: TreeNode; readonly level: number }
  | {
      readonly type: "draft";
      readonly key: TreeKey;
      readonly kind: "note" | "category";
      readonly parentPath: string;
      readonly level: number;
    };

export const DRAFT_KEY: TreeKey = "draft";

/**
 * 펼쳐진 카테고리만 따라 내려가며 화면에 보일 행을 순서대로 만든다.
 * 루트는 행으로 나오지 않는다. 루트의 자식이 0 레벨이다.
 * 새로 만드는 중이면 부모 바로 아래 첫 자리에 입력 행을 끼운다.
 */
export function buildRows(
  root: TreeCategoryNode,
  expanded: ReadonlySet<string>,
  editing: TreeEditing | null,
): readonly TreeRow[] {
  const draft =
    editing !== null && editing.kind !== "rename"
      ? { kind: editing.kind === "createNote" ? ("note" as const) : ("category" as const), parentPath: editing.parentPath }
      : null;

  const rows: TreeRow[] = [];

  const walk = (category: TreeCategoryNode, level: number): void => {
    if (draft !== null && draft.parentPath === category.path) {
      rows.push({ type: "draft", key: DRAFT_KEY, kind: draft.kind, parentPath: draft.parentPath, level });
    }
    for (const child of category.children) {
      rows.push({ type: "node", key: keyOf(child), node: child, level });
      if (child.kind === "category" && expanded.has(child.path)) walk(child, level + 1);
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

/**
 * 끌어다 놓을 노트 목록. 끈 노트가 선택에 들어 있으면 선택된 노트 전부를,
 * 아니면 끈 노트 하나만 옮긴다. 이미 대상 카테고리에 있는 노트는 뺀다.
 */
export function notesToMove(
  index: ReadonlyMap<TreeKey, TreeNode>,
  selectedKeys: ReadonlySet<TreeKey>,
  draggedKey: TreeKey,
  targetPath: string,
): readonly TreeNoteNode[] {
  const keys = selectedKeys.has(draggedKey) ? [...selectedKeys] : [draggedKey];
  return keys
    .map((key) => index.get(key))
    .filter((node): node is TreeNoteNode => node !== undefined && node.kind === "note")
    .filter((note) => note.categoryPath !== targetPath);
}
