import { joinCategoryPath, splitCategoryPath } from "@shared/vault-model/index.js";
import type { TreeCategory, TreeNote, VaultSession } from "@main/vault/index.js";
import { ToolError } from "./protocol.js";

/** 트리에서 노트·폴더를 찾는다. 도구가 받는 노트는 ID, 폴더는 경로("개발환경-구축/심화", 맨 위는 "")다. */

export interface VaultTree {
  readonly root: TreeCategory;
  readonly notes: ReadonlyMap<string, TreeNote>;
  readonly folders: ReadonlyMap<string, TreeCategory>;
}

export async function loadTree(session: VaultSession): Promise<VaultTree> {
  const root = await session.tree();
  const notes = new Map<string, TreeNote>();
  const folders = new Map<string, TreeCategory>();
  const walk = (category: TreeCategory): void => {
    folders.set(category.path, category);
    for (const child of category.children) {
      if (child.kind === "category") walk(child);
      else notes.set(child.id, child);
    }
  };
  walk(root);
  return { root, notes, folders };
}

/** 사용자가 붙여 넣은 "제목 (n_…)" · "캡션 (dg_…)" 에서 ID 를 꺼낸다. 없으면 받은 글 그대로 */
export function pastedId(text: string, prefix: "n" | "dg" | "img"): string {
  return new RegExp(`\\b${prefix}_[0-9a-f]{12}\\b`).exec(text)?.[0] ?? text.trim();
}

export function requireNote(tree: VaultTree, id: string): TreeNote {
  const note = tree.notes.get(pastedId(id, "n"));
  if (note === undefined) throw new ToolError(`노트 ${id} 를 찾지 못했습니다. search_notes 나 get_tree 로 ID 를 확인해 주세요.`);
  return note;
}

/** 폴더 경로를 정리한다. 앞뒤 "/" 와 "\\" 는 무시한다 */
export function normalizeFolderPath(path: string): string {
  return joinCategoryPath(splitCategoryPath(path.replace(/\\/g, "/")));
}

export function requireFolder(tree: VaultTree, path: string): TreeCategory {
  const folder = tree.folders.get(normalizeFolderPath(path));
  if (folder === undefined) throw new ToolError(`폴더 "${path}" 를 찾지 못했습니다. get_tree 의 경로를 써 주세요(맨 위는 빈 문자열).`);
  return folder;
}

/** "개발환경 구축 / 심화". 맨 위면 "(맨 위)" */
export function folderTitleOf(tree: VaultTree, path: string): string {
  const segments = splitCategoryPath(path);
  if (segments.length === 0) return "(맨 위)";
  const titles: string[] = [];
  for (let depth = 1; depth <= segments.length; depth += 1) {
    const folder = tree.folders.get(joinCategoryPath(segments.slice(0, depth)));
    titles.push(folder?.title ?? segments[depth - 1] ?? "");
  }
  return titles.join(" / ");
}

export function describeNote(tree: VaultTree, note: TreeNote): string {
  return `"${note.title}" (${note.id}, 폴더: ${folderTitleOf(tree, note.categoryPath)})`;
}
