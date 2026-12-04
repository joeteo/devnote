import { placeInOrder, type ChildPlacement } from "@shared/vault-model/index.js";
import type { TreeCategory } from "@main/vault/index.js";
import { ToolError } from "./protocol.js";
import { optionalString } from "./tool-args.js";
import type { OpenedVault } from "./vault-access.js";
import { loadTree, normalizeFolderPath, pastedId, requireFolder, type VaultTree } from "./vault-notes.js";

/**
 * 만들기·옮기기 도구의 자리 지정. before·after 는 기준(노트 ID 나 폴더 경로) 위·아래, at 은 폴더의 맨 앞·맨 끝이다.
 * 주지 않으면 앱에서 새로 만들 때와 같은 자리(순서를 정한 항목 뒤, 이름순)에 놓인다.
 */

const ANCHOR = "노트 ID(n_…) 나 폴더 경로";

export const POSITION_PROPERTIES = {
  before: { type: "string", description: `이 항목 바로 위에 놓는다. ${ANCHOR}. 그 항목이 든 폴더에 놓이므로 폴더를 따로 주지 않아도 된다` },
  after: { type: "string", description: `이 항목 바로 아래에 놓는다. ${ANCHOR}. 그 항목이 든 폴더에 놓이므로 폴더를 따로 주지 않아도 된다` },
  at: { type: "string", enum: ["first", "last"], description: "폴더의 맨 앞(first)·맨 끝(last)에 놓는다" },
} as const;

export const POSITION_NOTE = "before·after·at 은 하나만 준다. 셋 다 없으면 앱에서 새로 만들 때와 같은 자리(이름순)다.";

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
  if (/^n_[0-9a-f]{12}$/.test(noteId)) throw new ToolError(`기준 노트 ${noteId} 를 찾지 못했습니다. get_tree 로 확인해 주세요.`);
  const folder = requireFolder(tree, reference);
  if (folder.path === "") throw new ToolError("맨 위 폴더는 기준이 될 수 없습니다. at 을 쓰세요.");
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
  if (given.length > 1) throw new ToolError("before·after·at 은 하나만 주세요.");
  if (at !== undefined && at.trim() !== "") {
    if (at !== "first" && at !== "last") throw new ToolError('at 은 "first" 나 "last" 여야 합니다.');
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
      throw new ToolError(`기준 항목은 "${position.parentPath || "(맨 위)"}" 폴더에 있습니다. ${argName} 를 빼거나 그 폴더로 맞춰 주세요.`);
    }
    return folder;
  }
  if (position?.parentPath != null) return requireFolder(tree, position.parentPath);
  if (fallback !== null) return requireFolder(tree, fallback);
  throw new ToolError(`${argName} 나 before·after 중 하나가 필요합니다.`);
}

/** name 항목을 parentPath 폴더 안 자리에 놓는다. 트리를 다시 읽어 지금 보이는 순서에서 정한다 */
export async function applyPosition(vault: OpenedVault, parentPath: string, name: string, position: Position): Promise<void> {
  const tree = await loadTree(vault.session);
  const parent = tree.folders.get(normalizeFolderPath(parentPath));
  if (parent === undefined) return;
  const visible = parent.children.map((child) => (child.kind === "note" ? child.fileName : (child.path.split("/").pop() ?? "")));
  await vault.session.setChildOrder(parent.path, placeInOrder(visible, [name], position.placement), "ai");
}
