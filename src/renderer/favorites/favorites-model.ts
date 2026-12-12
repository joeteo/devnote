import type { TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { folderOfIntro, type TreeKey } from "../tree/tree-model.js";

export type DropPlace = "before" | "after";

/** 트리에 있는 일반 노트를 ID 로. 휴지통에 든 노트와 폴더 노트는 없다 */
function plainNotesById(index: ReadonlyMap<TreeKey, TreeNode>): ReadonlyMap<string, TreeNoteNode> {
  const notes = new Map<string, TreeNoteNode>();
  for (const node of index.values()) {
    if (node.kind === "note" && folderOfIntro(index, node) === null) notes.set(node.id, node);
  }
  return notes;
}

/** 즐겨찾기 칸에 보일 노트. 목록 순서대로, 트리에 없는 노트는 빼고 */
export function visibleFavorites(ids: readonly string[], index: ReadonlyMap<TreeKey, TreeNode>): readonly TreeNoteNode[] {
  const notes = plainNotesById(index);
  return ids.map((id) => notes.get(id)).filter((note): note is TreeNoteNode => note !== undefined);
}

/** 즐겨찾기에 넣을 수 있는 노트면 그 노트 */
export function favoritableNote(index: ReadonlyMap<TreeKey, TreeNode>, noteId: string | null): TreeNoteNode | null {
  if (noteId === null) return null;
  return plainNotesById(index).get(noteId) ?? null;
}

export function allFavorite(ids: readonly string[], noteIds: readonly string[]): boolean {
  return noteIds.length > 0 && noteIds.every((id) => ids.includes(id));
}

/** 모두 즐겨찾기면 빼고, 아니면 없는 것만 끝에 더한다 */
export function toggledFavorites(ids: readonly string[], noteIds: readonly string[]): readonly string[] {
  if (allFavorite(ids, noteIds)) return ids.filter((id) => !noteIds.includes(id));
  return [...ids, ...noteIds.filter((id, at) => !ids.includes(id) && noteIds.indexOf(id) === at)];
}

/** moved 를 지금 순서 그대로 target 의 앞이나 뒤로 옮긴다. target 이 옮길 것 안에 있으면 그대로 둔다 */
export function movedFavorites(ids: readonly string[], moved: readonly string[], target: string, place: DropPlace): readonly string[] {
  if (moved.includes(target) || !ids.includes(target)) return ids;
  const moving = ids.filter((id) => moved.includes(id));
  if (moving.length === 0) return ids;
  const rest = ids.filter((id) => !moved.includes(id));
  const at = rest.indexOf(target) + (place === "after" ? 1 : 0);
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}
