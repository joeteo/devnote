import { splitCategoryPath } from "@shared/vault-model/index.js";
import { breadcrumbOf, type TreeCategory, type TreeEntry, type TreeNote } from "./tree.js";

/** "AI에게 숨기기"(설계서 8.5) 를 트리에 적용한다. 숨긴 폴더 안의 것은 모두 숨은 것이다 */

/** 숨긴 노트·폴더를 뺀 트리. MCP 가 보는 Vault 다 */
export function withoutAiHidden(root: TreeCategory): TreeCategory {
  const children = root.children
    .filter((child) => child.aiHidden !== true)
    .map((child): TreeEntry => (child.kind === "category" ? withoutAiHidden(child) : child));
  const introNoteId = children.some((child) => child.kind === "note" && child.id === root.introNoteId) ? root.introNoteId : null;
  const noteCount = children.reduce((total, child) => total + (child.kind === "category" ? child.noteCount : 1), introNoteId === null ? 0 : -1);
  return { ...root, children, introNoteId, noteCount };
}

/** 자기나 위 폴더 때문에 숨은 노트 */
export function aiHiddenNotes(root: TreeCategory): readonly TreeNote[] {
  const collect = (category: TreeCategory, inHidden: boolean): TreeNote[] =>
    category.children.flatMap((child) => {
      const hidden = inHidden || child.aiHidden === true;
      if (child.kind === "category") return collect(child, hidden);
      return hidden ? [child] : [];
    });
  return collect(root, false);
}

/** 숨긴 폴더이거나 그 안인가 */
export function isAiHiddenFolder(root: TreeCategory, categoryPath: string): boolean {
  return breadcrumbOf(root, categoryPath).some((folder) => folder.aiHidden === true);
}

/** 그 자리의 노트가 숨었는가. ID 를 읽지 못해 트리에 없는 노트도 폴더로 가린다 */
export function isAiHiddenNote(root: TreeCategory, categoryPath: string, fileName: string): boolean {
  const trail = breadcrumbOf(root, categoryPath);
  if (trail.some((folder) => folder.aiHidden === true)) return true;
  const folder = splitCategoryPath(categoryPath).length === 0 ? root : trail[trail.length - 1];
  return folder?.children.some((child) => child.kind === "note" && child.fileName === fileName && child.aiHidden === true) === true;
}

/** 안에(하위 폴더까지) 숨긴 노트나 폴더가 있는가 */
export function containsAiHidden(category: TreeCategory): boolean {
  return category.children.some((child) => child.aiHidden === true || (child.kind === "category" && containsAiHidden(child)));
}
