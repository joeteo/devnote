import { Node } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { editorText } from "./messages/index.js";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: { insertPageBreak: () => ReturnType };
  }
}

/**
 * 페이지 나누기(설계서 4절). 그 아래 내용은 PDF·인쇄에서 다음 페이지부터 시작한다.
 * 화면에는 옅은 선과 이름으로 보인다. 맨 바깥 줄에서만 넣는다(목록·표 안에서 Ctrl+Enter 는 줄바꿈 그대로)
 */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  // 줄바꿈(HardBreak)의 Mod-Enter 보다 먼저 받는다
  priority: 110,

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML() {
    return ["div", { "data-page-break": "" }];
  },

  addNodeView() {
    return () => {
      const dom = document.createElement("div");
      dom.setAttribute("data-page-break", "");
      dom.className = "page-break";
      dom.contentEditable = "false";
      const label = document.createElement("span");
      label.className = "page-break-label";
      label.textContent = editorText().pageBreak;
      dom.appendChild(label);
      return { dom };
    };
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain, state }) => {
          const { $from } = state.selection;
          if ($from.depth > 1) return false;
          return chain()
            .insertContent({ type: this.name })
            .command(({ tr, dispatch }) => {
              if (dispatch === undefined) return true;
              const { $to } = tr.selection;
              if ($to.nodeAfter?.isTextblock === true) {
                tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1));
              } else {
                const paragraph = state.schema.nodes["paragraph"]?.create();
                if (paragraph !== undefined) {
                  tr.insert($to.pos, paragraph);
                  tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1));
                }
              }
              tr.scrollIntoView();
              return true;
            })
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() };
  },
});
