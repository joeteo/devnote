import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView, NodeView } from "@tiptap/pm/view";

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
 * 번호를 CSS 로만 그리면 빈 요소가 되어 Chromium 에서 그 줄의 Home·End 가 움직이지 않는다. 글자로 넣는다.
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
  /** 각주 입력창을 연다. pos 는 참조의 위치. 화면이 없는 편집기에서는 null. */
  readonly onEdit: ((pos: number) => void) | null;
}

/** 인라인 HTML 에서 글자만 */
export function footnoteText(content: string): string {
  const holder = document.createElement("template");
  holder.innerHTML = content;
  return (holder.content.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * 같은 화면 줄의 끝까지 간 위치. Chromium 은 편집 못 하는 인라인 요소가 있는 줄에서
 * Home·End 로 커서를 옮기지 못하므로, 각주가 든 문단에서는 직접 옮긴다.
 */
function lineBoundary(view: EditorView, direction: -1 | 1): number | null {
  const { $head } = view.state.selection;
  if (!$head.parent.isTextblock) return null;
  let hasFootnote = false;
  $head.parent.forEach((child) => {
    if (child.type.name === "footnote") hasFootnote = true;
  });
  if (!hasFootnote) return null;

  const limit = direction < 0 ? $head.start() : $head.end();
  const lineTop = view.coordsAtPos($head.pos, direction).top;
  let pos = $head.pos;
  while (pos !== limit) {
    const next = pos + direction;
    if (Math.abs(view.coordsAtPos(next, -direction).top - lineTop) > 2) break;
    pos = next;
  }
  return pos;
}

function moveToLineBoundary(view: EditorView, direction: -1 | 1, extend: boolean): boolean {
  const target = lineBoundary(view, direction);
  if (target === null) return false;
  const { anchor } = view.state.selection;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, extend ? anchor : target, target)).scrollIntoView());
  return true;
}

class FootnoteView implements NodeView {
  readonly dom: HTMLElement;

  constructor(
    private node: ProseMirrorNode,
    getPos: () => number | undefined,
    onEdit: (pos: number) => void,
  ) {
    this.dom = document.createElement("sup");
    this.dom.className = "footnote-ref";
    this.dom.setAttribute("role", "button");
    this.dom.setAttribute("aria-label", "각주");
    this.dom.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const pos = getPos();
      if (pos !== undefined) onEdit(pos);
    });
    this.render();
  }

  private render(): void {
    const text = footnoteText(this.node.attrs["content"] as string);
    this.dom.dataset["preview"] = text === "" ? "빈 각주" : text;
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
    return { onEdit: null };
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
    if (onEdit === null) return null;
    return ({ node, getPos }) => new FootnoteView(node, getPos, onEdit);
  },

  addProseMirrorPlugins() {
    if (this.options.onEdit === null) return [];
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
    return {
      "Mod-Alt-f": () => this.editor.commands.insertFootnote(),
      Home: () => moveToLineBoundary(this.editor.view, -1, false),
      End: () => moveToLineBoundary(this.editor.view, 1, false),
      "Shift-Home": () => moveToLineBoundary(this.editor.view, -1, true),
      "Shift-End": () => moveToLineBoundary(this.editor.view, 1, true),
    };
  },
});
