import { Node, type Editor } from "@tiptap/core";
import { NodeSelection, TextSelection, type EditorState } from "@tiptap/pm/state";
import { editorText } from "./messages/index.js";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: { insertPageBreak: () => ReturnType };
  }
  interface Storage {
    pageBreak: { enabled: boolean };
  }
}

/** 페이지 구분 표시를 켠 노트에서만 페이지 나누기를 넣는다. 이미 든 것은 꺼져도 그대로 보인다 */
export function pageBreakEnabled(editor: Editor): boolean {
  return editor.storage.pageBreak.enabled;
}

export function setPageBreakEnabled(editor: Editor, enabled: boolean): void {
  editor.storage.pageBreak.enabled = enabled;
}

/** 맨 바깥 줄이거나 맨 바깥 블록(그림 등)을 고른 상태 */
function atTopLevel(state: EditorState): boolean {
  return state.selection.$from.depth <= 1;
}

/**
 * 페이지 나누기(설계서 4절). 그 아래 내용은 PDF·인쇄에서 다음 페이지부터 시작한다.
 * 화면에는 옅은 이중선으로 보이고 마우스를 올리면 이름이 뜬다. 맨 바깥 줄에서만 넣는다(목록·표 안에서 Ctrl+Enter 는 줄바꿈 그대로).
 * 블록이 골라져 있으면 그것을 바꾸지 않고 바로 뒤에 넣는다
 */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  // 줄바꿈(HardBreak)의 Mod-Enter 보다 먼저 받는다
  priority: 110,

  addStorage() {
    return { enabled: false };
  },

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
      dom.title = editorText().pageBreak;
      return { dom };
    };
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain, state }) => {
          if (!this.storage.enabled || !atTopLevel(state)) return false;
          const { selection } = state;
          const at = selection instanceof NodeSelection ? selection.to : { from: selection.from, to: selection.to };
          return chain()
            .insertContentAt(at, { type: this.name })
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
    // 꺼진 노트의 맨 바깥 줄에서는 키를 삼킨다(줄바꿈도 넣지 않는다)
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() || (!this.storage.enabled && atTopLevel(this.editor.state)) };
  },
});
