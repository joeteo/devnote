import { Extension } from "@tiptap/core";
import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";

const LIST_ITEMS = new Set(["listItem", "taskItem"]);
const LISTS = new Set(["bulletList", "orderedList", "taskList"]);

/**
 * 항목 글 끝에서 Delete: 바로 아래 하위 항목의 글을 이 줄에 잇고, 그 하위 항목의 하위 항목들은 한 단계 올려 이 항목의 하위 목록 맨 앞에 둔다(설계서 9절).
 * 하위 항목이 바로 아래에 없으면 false 를 돌려 목록 기본 처리에 맡긴다.
 */
export function joinChildItemForward(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { selection } = state;
  if (!selection.empty) return false;
  const $cursor = selection.$from;
  const line = $cursor.parent;
  if (!line.isTextblock || $cursor.parentOffset !== line.content.size || $cursor.depth < 2) return false;
  const itemDepth = $cursor.depth - 1;
  const item = $cursor.node(itemDepth);
  if (!LIST_ITEMS.has(item.type.name)) return false;
  const sublist = item.maybeChild($cursor.index(itemDepth) + 1);
  const child = sublist?.firstChild;
  const childLine = child?.firstChild;
  if (sublist === null || sublist === undefined || !LISTS.has(sublist.type.name) || child === null || child === undefined || childLine === null || childLine === undefined || !childLine.isTextblock) return false;

  // 하위 항목의 나머지: 같은 종류 목록의 항목은 하위 목록 맨 앞으로, 그 밖의 블록은 이은 줄 바로 아래로
  const lifted: ProseMirrorNode[] = [];
  const blocks: ProseMirrorNode[] = [];
  child.forEach((block, _, index) => {
    if (index === 0) return;
    if (block.type === sublist.type) block.forEach((liftedItem) => lifted.push(liftedItem));
    else blocks.push(block);
  });
  const siblings: ProseMirrorNode[] = [];
  sublist.forEach((sibling, _, index) => {
    if (index > 0) siblings.push(sibling);
  });

  const joined = line.type.create(line.attrs, line.content.append(childLine.content), line.marks);
  const rest = [...lifted, ...siblings];
  const replacement = Fragment.from([joined, ...blocks, ...(rest.length === 0 ? [] : [sublist.type.create(sublist.attrs, rest)])]);
  if (dispatch !== undefined) {
    const from = $cursor.before();
    const to = $cursor.after() + sublist.nodeSize;
    const tr = state.tr.replaceWith(from, to, replacement);
    tr.setSelection(TextSelection.create(tr.doc, from + 1 + line.content.size));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/** 목록 기본 키 처리(ListKeymap)보다 먼저 받는다 */
export const ListJoinForward = Extension.create({
  name: "listJoinForward",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Delete: () => this.editor.commands.command(({ state, dispatch }) => joinChildItemForward(state, dispatch)),
    };
  },
});
