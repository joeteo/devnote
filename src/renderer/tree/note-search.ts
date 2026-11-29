import type { TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { categoryTrail, type TreeKey } from "./tree-model.js";

export interface NoteSearchResult {
  readonly note: TreeNoteNode;
  /** 노트가 든 카테고리 경로. "개발환경 구축 / Docker" */
  readonly trail: string;
}

/**
 * 노트 제목으로 찾는다. 노트 링크(`[[`, Ctrl+K)와 빠른 열기가 같은 검색을 쓴다.
 * 제목이 검색어로 시작하면 앞에, 제목 중간에 있으면 그다음, 카테고리 이름에만 있으면 끝에 둔다.
 * 검색어가 비면 최근에 고친 순서.
 */
export function searchNotes(index: ReadonlyMap<TreeKey, TreeNode>, query: string, limit = 8): readonly NoteSearchResult[] {
  const needle = query.trim().toLowerCase();
  const scored: { note: TreeNoteNode; trail: string; rank: number }[] = [];
  for (const node of index.values()) {
    if (node.kind !== "note") continue;
    const trail = categoryTrail(index, node.categoryPath)
      .map((category) => category.title)
      .join(" / ");
    const rank = rankOf(node.title.toLowerCase(), trail.toLowerCase(), needle);
    if (rank !== null) scored.push({ note: node, trail, rank });
  }
  scored.sort((a, b) => a.rank - b.rank || (b.note.updated ?? "").localeCompare(a.note.updated ?? "") || a.note.title.localeCompare(b.note.title));
  return scored.slice(0, limit).map(({ note, trail }) => ({ note, trail }));
}

function rankOf(title: string, trail: string, needle: string): number | null {
  if (needle === "") return 0;
  if (title.startsWith(needle)) return 0;
  if (title.includes(needle)) return 1;
  if (trail.includes(needle)) return 2;
  return null;
}
