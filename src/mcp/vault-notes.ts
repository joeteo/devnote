import { joinCategoryPath, splitCategoryPath, stripFolderTag } from "@shared/vault-model/index.js";
import { breadcrumbOf, withoutAiHidden, type TreeCategory, type TreeNote, type VaultSession } from "@main/vault/index.js";
import { ToolError } from "./protocol.js";

/**
 * 트리에서 노트·폴더를 찾는다. 도구가 받는 노트는 ID, 폴더는 경로("개발환경-구축/심화", 맨 위는 "")다.
 * 사용자가 AI 에게 숨긴 것은 트리에 없다(설계서 8.5).
 */

export interface VaultTree {
  /** 지금 연 Vault 폴더. 찾지 못했을 때 어느 Vault 를 봤는지 알린다 */
  readonly vaultRoot: string;
  readonly root: TreeCategory;
  /** 숨긴 것까지 든 원래 트리. 숨김을 가리거나 순서를 정할 때만 쓴다. 결과에 내보내지 않는다 */
  readonly full: TreeCategory;
  readonly notes: ReadonlyMap<string, TreeNote>;
  readonly folders: ReadonlyMap<string, TreeCategory>;
}

export async function loadTree(session: VaultSession): Promise<VaultTree> {
  const full = await session.tree();
  const root = withoutAiHidden(full);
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
  return { vaultRoot: session.layout.root, root, full, notes, folders };
}

/** 숨긴 것까지 든 트리의 그 폴더 */
export function fullFolderOf(tree: VaultTree, path: string): TreeCategory | undefined {
  if (path === "") return tree.full;
  return breadcrumbOf(tree.full, path).find((folder) => folder.path === path);
}

/** 사용자가 붙여 넣은 "제목 (n_…)" · "캡션 (dg_…)" 에서 ID 를 꺼낸다. 없으면 받은 글 그대로 */
export function pastedId(text: string, prefix: "n" | "dg" | "img"): string {
  return new RegExp(`\\b${prefix}_[0-9a-f]{12}\\b`).exec(text)?.[0] ?? text.trim();
}

/** 맨 위 폴더의 이름(맨 위 폴더는 경로도 이름도 비어 있다) */
export const TOP_LEVEL = "(top level)";

export function requireNote(tree: VaultTree, id: string): TreeNote {
  const note = tree.notes.get(pastedId(id, "n"));
  if (note === undefined) throw new ToolError(noteNotFound(tree, id));
  return note;
}

/** ID 를 찾지 못했을 때. 사용자가 앱에서 다른 Vault 로 바꾸기 전에 복사한 ID 일 수 있다 */
export function noteNotFound(tree: VaultTree, id: string): string {
  return [
    `Couldn't find note ${id}. It isn't in the vault DevNote has open (${tree.vaultRoot}).`,
    "If the ID was copied wrong, check it with search_notes or get_tree. If the note is in another vault, tell the user to open that vault in the DevNote app and ask again.",
    "The user may also have hidden it from AI in DevNote.",
  ].join(" ");
}

/** 폴더 경로를 정리한다. 앞뒤 "/" 와 "\\" 는 무시한다 */
export function normalizeFolderPath(path: string): string {
  return joinCategoryPath(splitCategoryPath(stripFolderTag(path).replace(/\\/g, "/")));
}

export function requireFolder(tree: VaultTree, path: string): TreeCategory {
  const folder = tree.folders.get(normalizeFolderPath(path));
  if (folder === undefined) throw new ToolError(`Couldn't find folder "${path}". Use a path from get_tree (the top level is an empty string).`);
  return folder;
}

/** "개발환경 구축 / 심화". 맨 위면 TOP_LEVEL */
export function folderTitleOf(tree: VaultTree, path: string): string {
  const segments = splitCategoryPath(path);
  if (segments.length === 0) return TOP_LEVEL;
  const titles: string[] = [];
  for (let depth = 1; depth <= segments.length; depth += 1) {
    const folder = tree.folders.get(joinCategoryPath(segments.slice(0, depth)));
    titles.push(folder?.title ?? segments[depth - 1] ?? "");
  }
  return titles.join(" / ");
}

export function describeNote(tree: VaultTree, note: TreeNote): string {
  return `"${note.title}" (${note.id}, folder: ${folderTitleOf(tree, note.categoryPath)})`;
}
