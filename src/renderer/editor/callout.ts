import { Node } from "@tiptap/core";
import { DEFAULT_CALLOUT_KIND, isCalloutKind, type CalloutKind } from "./callout-kinds.js";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      /** 지금 블록을 콜아웃으로 감싼다. */
      setCallout: (kind?: CalloutKind) => ReturnType;
    };
  }
}

/** div[data-callout]. 안에 블록을 담는다. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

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

  addKeyboardShortcuts() {
    return {
      // 콜아웃 안에서 종류 목록을 연다. 코드블록 안이면 코드블록이 언어 목록을 연다(같은 키, 가장 안쪽 상자)
      "Mod-Alt-l": () => {
        const { $from } = this.editor.state.selection;
        if ($from.parent.type.name === "codeBlock") return false;
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          if ($from.node(depth).type !== this.type) continue;
          const dom = this.editor.view.nodeDOM($from.before(depth));
          const trigger = dom instanceof HTMLElement ? dom.querySelector<HTMLButtonElement>(".callout-icon") : null;
          trigger?.click();
          return trigger != null;
        }
        return false;
      },
    };
  },

  addCommands() {
    return {
      setCallout:
        (kind = DEFAULT_CALLOUT_KIND) =>
        ({ commands }) =>
          commands.wrapIn(this.name, { kind }),
    };
  },
});
