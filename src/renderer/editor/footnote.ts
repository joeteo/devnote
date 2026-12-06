import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView, NodeView } from "@tiptap/pm/view";
import { editorText } from "./messages/index.js";

/** 각주 참조 화면에 문서 순서 번호를 쓴다. */
function numberFootnotes(view: EditorView): void {
  let number = 0;
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "footnote") return;
    number += 1;
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement && dom.textContent !== String(number)) dom.textContent = String(number);
  });
}

/**
 * 각주 참조. 저장 형식은 본문의 sup[data-fn] 과 문서 끝 section[data-footnotes] 의 항목이지만,
 * 편집기에서는 참조가 내용을 품는다(content: 인라인 HTML). 번호는 화면을 고칠 때마다 문서 순서로 다시 쓰고,
 * 저장할 때 schema-bridge 가 문서 끝 목록을 만든다.
 * 번호는 CSS 가 아니라 글자로 넣는다. 빈 요소는 Chromium 에서 그 줄의 커서 이동을 망가뜨린다.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: {
      /** 커서 자리(고른 글이 있으면 그 끝)에 빈 각주를 넣고 입력창을 연다. */
      insertFootnote: () => ReturnType;
    };
  }
}

export interface FootnoteOptions {
  /** 각주 입력창을 연다. pos 는 참조의 위치. 고칠 수 없는 편집기에서는 null. */
  readonly onEdit: ((pos: number) => void) | null;
  /** 화면에 그리는 편집기인가(읽기 전용 미리보기 포함). 아니면 번호를 매기지 않는다 */
  readonly drawn: boolean;
}

/** 인라인 HTML 에서 글자만 */
export function footnoteText(content: string): string {
  const holder = document.createElement("template");
  holder.innerHTML = content;
  return (holder.content.textContent ?? "").replace(/\s+/g, " ").trim();
}

class FootnoteView implements NodeView {
  readonly dom: HTMLElement;

  constructor(
    private node: ProseMirrorNode,
    getPos: () => number | undefined,
    onEdit: ((pos: number) => void) | null,
  ) {
    this.dom = document.createElement("sup");
    this.dom.className = "footnote-ref";
    this.dom.setAttribute("aria-label", editorText().footnote);
    if (onEdit !== null) {
      this.dom.setAttribute("role", "button");
      this.dom.addEventListener("mousedown", (event) => {
        event.preventDefault();
        const pos = getPos();
        if (pos !== undefined) onEdit(pos);
      });
    }
    this.render();
  }

  private render(): void {
    const text = footnoteText(this.node.attrs["content"] as string);
    this.dom.dataset["preview"] = text === "" ? editorText().emptyFootnote : text;
  }

  update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

export const Footnote = Node.create<FootnoteOptions>({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { onEdit: null, drawn: false };
  },

  addAttributes() {
    return {
      content: {
        default: "",
        parseHTML: (element: HTMLElement) => element.getAttribute("data-content") ?? "",
        renderHTML: (attributes: Record<string, unknown>) => ({ "data-content": attributes["content"] }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "sup[data-fn]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["sup", mergeAttributes({ "data-fn": "" }, HTMLAttributes)];
  },

  addNodeView() {
    const onEdit = this.options.onEdit;
    if (!this.options.drawn && onEdit === null) return null;
    return ({ node, getPos }) => new FootnoteView(node, getPos, onEdit);
  },

  addProseMirrorPlugins() {
    if (!this.options.drawn && this.options.onEdit === null) return [];
    return [
      new Plugin({
        view: (view) => {
          numberFootnotes(view);
          return { update: numberFootnotes };
        },
      }),
    ];
  },

  addCommands() {
    return {
      insertFootnote:
        () =>
        ({ state, chain }) => {
          const at = state.selection.to;
          const inserted = chain()
            .setTextSelection(at)
            .insertContent({ type: this.name, attrs: { content: "" } })
            .run();
          if (inserted) this.options.onEdit?.(at);
          return inserted;
        },
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Alt-f": () => this.editor.commands.insertFootnote() };
  },
});
