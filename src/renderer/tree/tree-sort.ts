import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { orderNameOf } from "./drop-intent.js";

/** 폴더 우클릭 "정렬" 의 기준. 정렬은 한 번 줄 세우기이고, 결과는 폴더 순서 목록에 저장된다 */
export type TreeSortKey = "title" | "updated" | "created";
export type TreeSortDirection = "ascending" | "descending";

export interface TreeSort {
  readonly key: TreeSortKey;
  readonly direction: TreeSortDirection;
}

/** 정렬 대상: 폴더 바로 아래 항목 중 트리에 보이는 것. 폴더 노트는 폴더 줄이 대신하므로 뺀다 */
export function sortableChildren(category: TreeCategoryNode): readonly TreeNode[] {
  return category.children.filter((child) => !(child.kind === "note" && child.id === category.introNoteId));
}

/**
 * 정렬한 순서 목록(폴더명·노트 파일명). 폴더를 위, 노트를 아래에 모은다.
 * 날짜 정렬에서 폴더는 제목순이고, 날짜가 없는 노트는 방향과 상관없이 맨 뒤다. 폴더 노트는 맨 앞에 둔다
 */
export function sortedChildOrder(category: TreeCategoryNode, sort: TreeSort, locale: string): readonly string[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const byTitle = (left: TreeNode, right: TreeNode): number => collator.compare(left.title, right.title);
  const sign = sort.direction === "ascending" ? 1 : -1;

  const children = sortableChildren(category);
  const folders = children.filter((child) => child.kind === "category");
  const notes = children.filter((child): child is TreeNoteNode => child.kind === "note");

  const sortedFolders = [...folders].sort((left, right) => (sort.key === "title" ? sign * byTitle(left, right) : byTitle(left, right)));
  const sortedNotes = [...notes].sort((left, right) => {
    if (sort.key === "title") return sign * byTitle(left, right);
    const leftTime = timeOf(left[sort.key]);
    const rightTime = timeOf(right[sort.key]);
    if (leftTime === null || rightTime === null) {
      if (leftTime !== rightTime) return leftTime === null ? 1 : -1;
      return byTitle(left, right);
    }
    return sign * (leftTime - rightTime) || byTitle(left, right);
  });

  const intro = category.children.filter((child) => child.kind === "note" && child.id === category.introNoteId);
  return [...intro, ...sortedFolders, ...sortedNotes].map(orderNameOf);
}

function timeOf(value: string | null): number | null {
  if (value === null) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}
