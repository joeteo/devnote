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

  addCommands() {
    return {
      setCallout:
        (kind = DEFAULT_CALLOUT_KIND) =>
        ({ commands }) =>
          commands.wrapIn(this.name, { kind }),
    };
  },
});
