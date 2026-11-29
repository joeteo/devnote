import { Node } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { liftTarget } from "@tiptap/pm/transform";
import { DEFAULT_CALLOUT_KIND, isCalloutKind, type CalloutKind } from "./callout-kinds.js";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      /** 지금 블록을 콜아웃으로 감싼다. */
      setCallout: (kind?: CalloutKind) => ReturnType;
      /** 커서가 든 콜아웃을 풀어 안의 블록만 남긴다. */
      unsetCallout: () => ReturnType;
    };
  }
}

/** pos 에 있는 콜아웃을 풀어 안의 블록을 그 자리에 둔다. */
export function liftCalloutAt(tr: Transaction, pos: number): boolean {
  const node = tr.doc.nodeAt(pos);
  if (node === null || node.type.name !== "callout") return false;
  const range = tr.doc.resolve(pos + 1).blockRange(tr.doc.resolve(pos + node.nodeSize - 1));
  if (range === null) return false;
  const target = liftTarget(range);
  if (target === null) return false;
  tr.lift(range, target);
  return true;
}

/** 커서를 품은 가장 가까운 콜아웃의 위치. 없으면 null. */
function enclosingCalloutPos(tr: Transaction): number | null {
  const { $from } = tr.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "callout") return $from.before(depth);
  }
  return null;
}

/** div[data-callout]. 안에 블록을 담는다. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  // 첫 줄 맨 앞 Backspace 를 기본 keymap(joinBackward)보다 먼저 받는다
  priority: 1000,

  addAttributes() {
    return {
      kind: {
        default: DEFAULT_CALLOUT_KIND,
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute("data-callout");
          return isCalloutKind(value) ? value : DEFAULT_CALLOUT_KIND;
        },
        renderHTML: (attributes: Record<string, unknown>) => ({ "data-callout": attributes["kind"] }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", HTMLAttributes, 0];
  },

  addCommands() {
    return {
      setCallout:
        (kind = DEFAULT_CALLOUT_KIND) =>
        ({ commands }) =>
          commands.wrapIn(this.name, { kind }),
      unsetCallout:
        () =>
        ({ tr, dispatch }) => {
          const pos = enclosingCalloutPos(tr);
          if (pos === null) return false;
          if (dispatch === undefined) return true;
          return liftCalloutAt(tr, pos);
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // 첫 줄 맨 앞에서 Backspace: 콜아웃이 풀리고 글은 남는다
      Backspace: () => {
        const { selection } = this.editor.state;
        const { $from } = selection;
        if (!selection.empty || $from.parentOffset !== 0 || $from.depth < 2) return false;
        const calloutDepth = $from.depth - 1;
        if ($from.node(calloutDepth).type.name !== this.name || $from.index(calloutDepth) !== 0) return false;
        return this.editor.commands.unsetCallout();
      },
    };
  },
});
