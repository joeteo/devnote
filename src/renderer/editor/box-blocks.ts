import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";

/**
 * 콜아웃·접기 글·이미지·표·코드블록·수식처럼 상자로 보이는 블록의 앞뒤 지우기.
 * 바로 뒤 줄 맨 앞에서 Backspace, 바로 앞 줄 끝에서 Delete 를 누르면 상자를 통째로 고르고, 한 번 더 누르면 지운다.
 * 글이 상자 안으로 빨려 들어가거나 상자가 풀리지 않는다.
 */
const BOX_TYPES = new Set(["callout", "details", "figure", "figureGroup", "table", "codeBlock", "mathBlock"]);

const isBox = (node: ProseMirrorNode | null | undefined): node is ProseMirrorNode => node != null && BOX_TYPES.has(node.type.name);

/** 커서가 든 글 블록의 바로 앞(-1)·뒤(+1) 형제. 없으면 null. */
function sibling($from: ResolvedPos, direction: -1 | 1): { readonly node: ProseMirrorNode; readonly pos: number } | null {
  const depth = $from.depth - 1;
  if (depth < 0) return null;
  const index = $from.index(depth) + direction;
  const parent = $from.node(depth);
  if (index < 0 || index >= parent.childCount) return null;
  const node = parent.child(index);
  const pos = direction === -1 ? $from.before() - node.nodeSize : $from.after();
  return { node, pos };
}

/** 커서가 상자의 첫 글 블록 맨 앞에 있으면 그 상자. 표와 접기 글은 제 키가 맡는다 */
function enclosingBoxAtStart($from: ResolvedPos): { readonly node: ProseMirrorNode; readonly pos: number } | null {
  for (let depth = $from.depth - 1; depth > 0; depth -= 1) {
    if ($from.index(depth) !== 0) return null;
    const node = $from.node(depth);
    if (isBox(node) && node.type.name !== "table" && node.type.name !== "details") return { node, pos: $from.before(depth) };
  }
  return null;
}

/** 글 끝이 상자면 그 아래를 눌렀을 때 빈 줄을 만들어 커서를 둔다. 빈 줄을 미리 저장해 두지는 않는다. */
const continueBelowLastBox = new Plugin({
  props: {
    handleDOMEvents: {
      mousedown: (view, event) => {
        const last = view.state.doc.lastChild;
        if (event.button !== 0 || !isBox(last)) return false;
        const lastPos = view.state.doc.content.size - last.nodeSize;
        const dom = view.nodeDOM(lastPos);
        if (!(dom instanceof HTMLElement) || event.clientY <= dom.getBoundingClientRect().bottom) return false;
        event.preventDefault();
        const end = view.state.doc.content.size;
        const tr = view.state.tr.insert(end, view.state.schema.nodes["paragraph"]!.create());
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
        view.focus();
        return true;
      },
    },
  },
});

export const BoxBlocks = Extension.create({
  name: "boxBlocks",
  // 기본 keymap(joinBackward·joinForward)보다 먼저 받는다
  priority: 1100,

  addProseMirrorPlugins() {
    return [continueBelowLastBox];
  },

  addKeyboardShortcuts() {
    const select = (pos: number): boolean => this.editor.commands.setNodeSelection(pos);
    return {
      Backspace: () => {
        const { selection } = this.editor.state;
        if (!selection.empty || selection.$from.parentOffset !== 0 || !selection.$from.parent.isTextblock) return false;
        const { $from } = selection;
        // 상자 안 첫 줄 맨 앞: 비었으면 상자를 지우고, 아니면 상자를 고른다(풀지 않는다)
        const box = enclosingBoxAtStart($from);
        if (box !== null) {
          if (box.node.textContent === "" && box.node.childCount === 1) {
            return this.editor.chain().deleteRange({ from: box.pos, to: box.pos + box.node.nodeSize }).insertContentAt(box.pos, { type: "paragraph" }).setTextSelection(box.pos + 1).run();
          }
          return select(box.pos);
        }
        const before = sibling($from, -1);
        if (before === null || !isBox(before.node)) return false;
        // 빈 줄이면 그 줄을 지우고 상자를 고른다
        if ($from.parent.content.size === 0) {
          return this.editor.chain().deleteRange({ from: $from.before(), to: $from.after() }).setNodeSelection(before.pos).run();
        }
        return select(before.pos);
      },
      Delete: () => {
        const { selection } = this.editor.state;
        const { $from } = selection;
        if (!selection.empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size) return false;
        const after = sibling($from, 1);
        if (after === null || !isBox(after.node)) return false;
        if ($from.parent.content.size === 0) {
          const start = $from.before();
          return this.editor.chain().deleteRange({ from: start, to: $from.after() }).setNodeSelection(start).run();
        }
        return select(after.pos);
      },
    };
  },
});
