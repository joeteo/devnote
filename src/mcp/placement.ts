import { placeInOrder, type ChildPlacement } from "@shared/vault-model/index.js";
import type { TreeCategory } from "@main/vault/index.js";
import { ToolError } from "./protocol.js";
import { optionalString } from "./tool-args.js";
import type { OpenedVault } from "./vault-access.js";
import { fullFolderOf, loadTree, normalizeFolderPath, noteNotFound, pastedId, requireFolder, TOP_LEVEL, type VaultTree } from "./vault-notes.js";

/**
 * 만들기·옮기기 도구의 자리 지정. before·after 는 기준(노트 ID 나 폴더 경로) 위·아래, at 은 폴더의 맨 앞·맨 끝이다.
 * 주지 않으면 앱에서 새로 만들 때와 같은 자리(폴더 맨 끝)에 놓인다.
 */

const ANCHOR = "A note ID (n_…) or folder path";

export const POSITION_PROPERTIES = {
  before: { type: "string", description: `Place it directly above this item. ${ANCHOR}. It goes into that item's folder, so no folder is needed.` },
  after: { type: "string", description: `Place it directly below this item. ${ANCHOR}. It goes into that item's folder, so no folder is needed.` },
  at: { type: "string", enum: ["first", "last"], description: "Place it at the start (first) or end (last) of the folder. When creating, also give the folder (or parent)." },
} as const;

export const POSITION_NOTE = "Give only one of before, after, or at. Without any of them, it goes where the app puts new items (the end of the folder).";

/** 기준 항목: 그 부모 폴더와 순서 목록 속 이름 */
interface Anchor {
  readonly parentPath: string;
  readonly name: string;
}

export interface Position {
  readonly placement: ChildPlacement;
  /** before·after 일 때 기준이 든 폴더 */
  readonly parentPath: string | null;
}

type Args = Readonly<Record<string, unknown>>;

function anchorOf(tree: VaultTree, reference: string): Anchor {
  const noteId = pastedId(reference, "n");
  const note = tree.notes.get(noteId);
  if (note !== undefined) return { parentPath: note.categoryPath, name: note.fileName };
  if (/^n_[0-9a-f]{12}$/.test(noteId)) throw new ToolError(`Anchor: ${noteNotFound(tree, noteId)}`);
  const folder = requireFolder(tree, reference);
  if (folder.path === "") throw new ToolError("The top-level folder can't be an anchor. Use at instead.");
  const segments = folder.path.split("/");
  return { parentPath: segments.slice(0, -1).join("/"), name: segments[segments.length - 1] ?? "" };
}

/** 도구 인자에서 자리를 읽는다. 없으면 null */
export function readPosition(tree: VaultTree, args: Args): Position | null {
  const before = optionalString(args, "before");
  const after = optionalString(args, "after");
  const at = optionalString(args, "at");
  const given = [before, after, at].filter((value) => value !== undefined && value.trim() !== "");
  if (given.length === 0) return null;
  if (given.length > 1) throw new ToolError("Give only one of before, after, or at.");
  if (at !== undefined && at.trim() !== "") {
    if (at !== "first" && at !== "last") throw new ToolError('at must be "first" or "last".');
    return { placement: { side: at }, parentPath: null };
  }
  const side = before !== undefined && before.trim() !== "" ? "before" : "after";
  const anchor = anchorOf(tree, (side === "before" ? before : after) ?? "");
  return { placement: { side, anchor: anchor.name }, parentPath: anchor.parentPath };
}

/**
 * 놓을 폴더를 정한다. 폴더 인자와 기준 중 하나는 있어야 하고, 둘 다 있으면 같아야 한다.
 * fallback 은 폴더 인자도 기준도 없을 때 쓰는 폴더(옮기기에서 지금 폴더). null 이면 폴더 인자가 꼭 있어야 한다
 */
export function targetFolder(tree: VaultTree, folderArg: string | undefined, position: Position | null, argName: string, fallback: string | null = null): TreeCategory {
  if (folderArg !== undefined) {
    const folder = requireFolder(tree, folderArg);
    if (position?.parentPath != null && position.parentPath !== folder.path) {
      throw new ToolError(`The anchor item is in the "${position.parentPath || TOP_LEVEL}" folder. Remove ${argName} or set it to that folder.`);
    }
    return folder;
  }
  if (position?.parentPath != null) return requireFolder(tree, position.parentPath);
  if (fallback !== null) return requireFolder(tree, fallback);
  throw new ToolError(`Either ${argName} or before/after is required.`);
}

/** name 항목을 parentPath 폴더 안 자리에 놓는다. 트리를 다시 읽어 지금 순서에서 정한다. 숨긴 항목까지 든 순서라야 앱에서 그 자리가 바뀌지 않는다 */
export async function applyPosition(vault: OpenedVault, parentPath: string, name: string, position: Position): Promise<void> {
  const tree = await loadTree(vault.session);
  const parent = fullFolderOf(tree, normalizeFolderPath(parentPath));
  if (parent === undefined) return;
  const visible = parent.children.map((child) => (child.kind === "note" ? child.fileName : (child.path.split("/").pop() ?? "")));
  await vault.session.setChildOrder(parent.path, placeInOrder(visible, [name], position.placement), "ai");
}
