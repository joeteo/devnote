import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import type { ExportEntry } from "@shared/export.js";
import { introNoteOf, type TreeItems } from "../tree/tree-model.js";
import { exportText } from "./messages/index.js";

/**
 * 내보낼 범위(설계서 10절). 트리에서 고른 항목을 트리 순서의 노트 목록으로 펼친다.
 * 폴더는 그 아래 노트로(하위 폴더 포함 여부를 따른다), 중복은 한 번만. 폴더 노트는 그 폴더의 첫 장이다.
 */

export interface ExportScope {
  /** 문서 이름. 노트 하나면 제목, 폴더 하나면 폴더 이름, 여럿이면 "첫 항목 외 N개" 꼴 */
  readonly title: string;
  /** 대화상자 요약 이름. 여럿이면 "선택한 항목 N개" */
  readonly summary: string;
  readonly entries: readonly ExportEntry[];
  readonly notes: readonly TreeNoteNode[];
  /** 하위 폴더가 있는 폴더가 들어 있다. "하위 폴더 포함" 을 보일지 정한다 */
  readonly hasSubfolders: boolean;
}

function treeOrder(root: TreeCategoryNode): ReadonlyMap<TreeNode, number> {
  const order = new Map<TreeNode, number>();
  const walk = (category: TreeCategoryNode): void => {
    for (const child of category.children) {
      order.set(child, order.size);
      if (child.kind === "category") walk(child);
    }
  };
  walk(root);
  return order;
}

function noteEntry(note: TreeNoteNode, depth: number, trail: readonly string[], folderNote = false): ExportEntry {
  return { kind: "note", note: { id: note.id, categoryPath: note.categoryPath, fileName: note.fileName }, depth, folderNote, trail };
}

function hasNotes(category: TreeCategoryNode, includeSubfolders: boolean): boolean {
  return category.children.some((child) => (child.kind === "note" ? true : includeSubfolders && hasNotes(child, true)));
}

/** 폴더 안을 트리 순서대로. 하위 폴더는 폴더 노트가 있으면 그것이, 없으면 이름 줄이 앞에 선다 */
function folderContents(category: TreeCategoryNode, depth: number, trail: readonly string[], includeSubfolders: boolean, into: ExportEntry[]): void {
  for (const child of category.children) {
    if (child.kind === "note") {
      if (child.id !== category.introNoteId) into.push(noteEntry(child, depth, trail));
      continue;
    }
    if (!includeSubfolders || !hasNotes(child, true)) continue;
    const intro = introNoteOf(child);
    into.push(intro === null ? { kind: "folder", title: child.title, depth } : noteEntry(intro, depth, trail, true));
    folderContents(child, depth + 1, [...trail, child.title], true, into);
  }
}

export function exportScope(root: TreeCategoryNode, items: TreeItems, includeSubfolders: boolean): ExportScope {
  const order = treeOrder(root);
  const picked: TreeNode[] = [...items.categories, ...items.notes].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const entries: ExportEntry[] = [];
  const single = picked.length === 1;
  for (const item of picked) {
    if (item.kind === "note") {
      entries.push(noteEntry(item, 0, []));
      continue;
    }
    const intro = introNoteOf(item);
    if (single) {
      if (intro !== null) entries.push(noteEntry(intro, 0, [], true));
      folderContents(item, 0, [], includeSubfolders, entries);
    } else if (intro !== null || hasNotes(item, includeSubfolders)) {
      entries.push(intro === null ? { kind: "folder", title: item.title, depth: 0 } : noteEntry(intro, 0, [], true));
      folderContents(item, 1, [item.title], includeSubfolders, entries);
    }
  }

  const byId = new Map<string, TreeNoteNode>();
  for (const node of order.keys()) if (node.kind === "note") byId.set(node.id, node);
  const notes = entries.flatMap((entry) => {
    const note = entry.kind === "note" ? byId.get(entry.note.id) : undefined;
    return note === undefined ? [] : [note];
  });

  const first = picked[0];
  const firstTitle = first === undefined ? "" : first.title;
  const text = exportText();
  return {
    title: single ? firstTitle : text.titleWithMore(firstTitle, picked.length - 1),
    summary: single ? firstTitle : text.selectedItems(picked.length),
    entries,
    notes,
    hasSubfolders: items.categories.some((category) => category.children.some((child) => child.kind === "category")),
  };
}
