import type { TreeNode } from "@shared/ipc/contract.js";
import { keyOf, type TreeItems, type TreeKey } from "./tree-model.js";

/**
 * 끌어 놓을 자리. 폴더 안으로(into) 또는 어떤 줄의 위·아래(between, 순서 바꾸기)
 * between 의 parentPath 는 그 줄이 든 폴더다. 다른 폴더의 줄 사이에 놓으면 옮기면서 그 자리에 넣는다.
 */
export type DropIntent =
  | { readonly kind: "into"; readonly targetPath: string }
  | { readonly kind: "between"; readonly parentPath: string; readonly anchorKey: TreeKey; readonly side: "before" | "after" };

/** 폴더명 또는 노트 파일명. 폴더 순서 목록(_category.json 의 order)에 쓰는 이름이다 */
export function orderNameOf(node: TreeNode): string {
  if (node.kind === "note") return node.fileName;
  const segments = node.path.split("/");
  return segments[segments.length - 1] ?? "";
}

export function parentPathOfNode(node: TreeNode): string {
  if (node.kind === "note") return node.categoryPath;
  return node.path.split("/").slice(0, -1).join("/");
}

/**
 * 마우스가 줄의 어느 높이에 있는가(0 위 끝 ~ 1 아래 끝)로 놓을 자리를 정한다.
 * 노트: 위 절반은 그 위, 아래 절반은 그 아래. 폴더: 위 1/4 은 그 위, 아래 1/4 은(접혀 있을 때) 그 아래, 가운데는 그 안.
 * 펼친 폴더의 아래쪽은 그 안(첫 자식 자리)이다.
 */
export function intentAt(node: TreeNode, ratio: number, expanded: boolean): DropIntent {
  const between = (side: "before" | "after"): DropIntent => ({ kind: "between", parentPath: parentPathOfNode(node), anchorKey: keyOf(node), side });
  if (node.kind === "note") return between(ratio < 0.5 ? "before" : "after");
  if (ratio < 0.25) return between("before");
  if (ratio > 0.75 && !expanded) return between("after");
  return { kind: "into", targetPath: node.path };
}

const isWithin = (path: string, ancestor: string): boolean => path === ancestor || path.startsWith(`${ancestor}/`);

/** 놓아도 되는 자리인가. 끄는 것 자신 옆이나, 끄는 폴더 자기 안으로는 놓지 않는다 */
export function canDrop(items: TreeItems, intent: DropIntent): boolean {
  const target = intent.kind === "into" ? intent.targetPath : intent.parentPath;
  if (items.categories.some((category) => isWithin(target, category.path))) return false;
  if (intent.kind === "between") {
    const dragged = new Set([...items.categories, ...items.notes].map(keyOf));
    if (dragged.has(intent.anchorKey)) return false;
  }
  return items.categories.length + items.notes.length > 0;
}
