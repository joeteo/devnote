import { InputRule, Node } from "@tiptap/core";
import { TextSelection, type EditorState } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { NodeView } from "@tiptap/pm/view";
import katex from "katex";
import { MATH_RENDER_OPTIONS } from "@shared/render/math.js";
import { editorText } from "./messages/index.js";

/**
 * 수식. 저장 형식은 span[data-math](문장 안) · div[data-math](블록)이고 LaTeX 원문이 진실이다.
 * 화면에는 KaTeX 로 그리고, 누르면 그 자리 입력창에서 고친다.
 */

export type MathKind = "mathInline" | "mathBlock";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    math: {
      /** 빈 수식 블록을 넣고 입력창을 연다. */
      insertMathBlock: () => ReturnType;
    };
  }
}

export interface MathOptions {
  /** 수식 입력창을 연다. 고칠 수 없는 편집기에서는 null. */
  readonly onEdit: ((pos: number) => void) | null;
  /** 화면에 그리는 편집기인가(읽기 전용 미리보기 포함). 아니면 저장 형식 그대로 둔다 */
  readonly drawn: boolean;
}

export function renderMath(target: HTMLElement, latex: string, displayMode: boolean): void {
  if (latex.trim() === "") {
    target.textContent = editorText().equation;
    target.classList.add("math-empty");
    return;
  }
  target.classList.remove("math-empty");
  katex.render(latex, target, { ...MATH_RENDER_OPTIONS, displayMode });
}

class MathView implements NodeView {
  readonly dom: HTMLElement;

  constructor(
    private node: ProseMirrorNode,
    getPos: () => number | undefined,
    onEdit: ((pos: number) => void) | null,
  ) {
    const block = node.type.name === "mathBlock";
    this.dom = document.createElement(block ? "div" : "span");
    this.dom.className = block ? "math-block" : "math-inline";
    this.dom.setAttribute("aria-label", editorText().equation);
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
    const latex = this.node.attrs["latex"] as string;
    this.dom.dataset["latex"] = latex;
    renderMath(this.dom, latex, this.node.type.name === "mathBlock");
  }

  update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs["latex"] !== this.node.attrs["latex"];
    this.node = node;
    if (changed) this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

function latexAttribute() {
  return {
    latex: {
      default: "",
      parseHTML: (element: HTMLElement) => element.getAttribute("data-math") ?? "",
      renderHTML: (attributes: Record<string, unknown>) => ({ "data-math": attributes["latex"] }),
    },
  };
}

export const MathInline = Node.create<MathOptions>({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { onEdit: null, drawn: false };
  },
  addAttributes: latexAttribute,
  parseHTML() {
    return [{ tag: "span[data-math]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes];
  },
  addNodeView() {
    const onEdit = this.options.onEdit;
    return this.options.drawn || onEdit !== null ? ({ node, getPos }) => new MathView(node, getPos, onEdit) : null;
  },

  /** $…$ 를 닫으면 문장 안 수식이 된다. 앞뒤에 공백이 붙은 $ 는 금액일 수 있어 두지 않는다. */
  addInputRules() {
    return [
      new InputRule({
        find: /(?<![$\\\w])\$([^$\s](?:[^$]*[^$\s])?)\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1];
          if (latex === undefined) return;
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },
});

export const MathBlock = Node.create<MathOptions>({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,

  addOptions() {
    return { onEdit: null, drawn: false };
  },
  addAttributes: latexAttribute,
  parseHTML() {
    return [{ tag: "div[data-math]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", HTMLAttributes];
  },
  addNodeView() {
    const onEdit = this.options.onEdit;
    return this.options.drawn || onEdit !== null ? ({ node, getPos }) => new MathView(node, getPos, onEdit) : null;
  },

  addCommands() {
    return {
      insertMathBlock:
        () =>
        ({ tr, dispatch }) => {
          const { $from } = tr.selection;
          if (!$from.parent.isTextblock || $from.depth === 0) return false;
          if (dispatch === undefined) return true;
          const node = this.type.create({ latex: "" });
          // 빈 줄이면 그 줄을 바꾸고, 글이 있으면 그 줄 아래에 넣는다
          const pos = $from.parent.content.size === 0 ? $from.before() : $from.after();
          if ($from.parent.content.size === 0) tr.replaceWith(pos, $from.after(), node);
          else tr.insert(pos, node);
          tr.setSelection(TextSelection.near(tr.doc.resolve(pos + node.nodeSize)));
          const onEdit = this.options.onEdit;
          if (onEdit !== null) queueMicrotask(() => onEdit(pos));
          return true;
        },
    };
  },

  /** 한 줄 전체가 $$…$$ 이면 수식 블록이 된다. 빈 줄에서 "$$ " 를 치면 빈 블록과 입력창. */
  addInputRules() {
    const replaceParagraph = (state: EditorState, from: number, latex: string): number => {
      const $from = state.doc.resolve(from);
      const start = $from.before();
      state.tr.replaceWith(start, $from.after(), this.type.create({ latex }));
      return start;
    };
    return [
      new InputRule({
        find: /^\$\$([^$]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const start = replaceParagraph(state, range.from, (match[1] ?? "").trim());
          // 다 친 수식은 고르지 않고 다음 줄로 넘어가 이어 쓴다. 고칠 때는 수식을 누른다
          const { tr } = state;
          const after = start + (tr.doc.nodeAt(start)?.nodeSize ?? 0);
          const next = tr.doc.nodeAt(after);
          if (next === null || !next.isTextblock || next.content.size > 0) tr.insert(after, state.schema.nodes["paragraph"]!.create());
          tr.setSelection(TextSelection.create(tr.doc, after + 1));
        },
      }),
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          const start = replaceParagraph(state, range.from, "");
          const onEdit = this.options.onEdit;
          if (onEdit !== null) queueMicrotask(() => onEdit(start));
        },
      }),
    ];
  },
});
