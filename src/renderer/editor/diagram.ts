import { Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { NodeView, ViewMutationRecord } from "@tiptap/pm/view";
import { renderDiagram } from "../diagram/mermaid-render.js";

/**
 * 다이어그램(설계서 4.4절). 저장 형식은 figure[data-diagram]>pre>code[data-lang=mermaid]+figcaption 이고
 * Mermaid 코드가 정본이다. 블록 내용이 곧 캡션이다. 그림은 보일 때 Mermaid 로 그린다.
 */

export interface DiagramOptions {
  /** 편집 화면을 연다. 화면이 없는 편집기에서는 null. */
  readonly onEdit: ((pos: number) => void) | null;
  /** 종류 고르기 창을 연다. 화면이 없는 편집기에서는 null. */
  readonly onPickKind: (() => void) | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    diagram: {
      /** 종류 고르기 창을 연다. 고르면 insertDiagram 으로 넣는다. */
      pickDiagramKind: () => ReturnType;
      /** 커서 자리에 다이어그램을 넣고 편집 화면을 연다. */
      insertDiagram: (source: string) => ReturnType;
      /** pos 의 다이어그램 코드를 바꾼다. */
      setDiagramSource: (pos: number, source: string) => ReturnType;
    };
  }
}

const ENGINE = "mermaid";

class DiagramView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly frame: HTMLElement;
  private shownSource: string | null = null;
  private destroyed = false;

  constructor(
    private node: ProseMirrorNode,
    private readonly getPos: () => number | undefined,
    onEdit: (pos: number) => void,
  ) {
    this.dom = document.createElement("figure");
    this.dom.setAttribute("data-diagram", ENGINE);
    this.frame = document.createElement("div");
    this.frame.className = "diagram-frame";
    this.frame.contentEditable = "false";
    this.contentDOM = document.createElement("figcaption");
    this.dom.append(this.frame, this.contentDOM);
    this.frame.addEventListener("dblclick", (event) => {
      event.preventDefault();
      const pos = this.getPos();
      if (pos !== undefined) onEdit(pos);
    });
    this.refresh();
  }

  private refresh(): void {
    this.dom.classList.toggle("has-caption", this.node.content.size > 0);
    const source = this.node.attrs["source"] as string;
    if (source === this.shownSource) return;
    this.shownSource = source;
    this.frame.classList.add("is-loading");
    void renderDiagram(source).then((result) => {
      if (this.destroyed || source !== this.shownSource) return;
      this.frame.classList.remove("is-loading");
      this.frame.classList.toggle("has-error", !result.ok);
      if (result.ok) {
        this.frame.innerHTML = result.svg;
        return;
      }
      const title = document.createElement("strong");
      title.textContent = "다이어그램을 그리지 못했습니다";
      const detail = document.createElement("span");
      detail.textContent = result.error;
      this.frame.replaceChildren(title, detail);
    });
  }

  update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.refresh();
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type !== "selection" && !this.contentDOM.contains(mutation.target);
  }

  stopEvent(event: Event): boolean {
    return event.type === "dblclick" && event.target instanceof globalThis.Node && this.frame.contains(event.target);
  }

  destroy(): void {
    this.destroyed = true;
  }
}

export const Diagram = Node.create<DiagramOptions>({
  name: "diagram",
  group: "block",
  content: "inline*",
  draggable: true,
  isolating: true,
  defining: true,

  addOptions() {
    return { onEdit: null, onPickKind: null };
  },

  addAttributes() {
    return {
      source: {
        default: "",
        parseHTML: (element: HTMLElement) => element.querySelector("pre > code")?.textContent ?? "",
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-diagram]",
        contentElement: (dom: HTMLElement) => dom.querySelector("figcaption") ?? document.createElement("figcaption"),
      },
    ];
  },

  renderHTML({ node }) {
    return [
      "figure",
      { "data-diagram": ENGINE },
      ["pre", ["code", { "data-lang": ENGINE }, node.attrs["source"] as string]],
      ["figcaption", 0],
    ];
  },

  addNodeView() {
    const onEdit = this.options.onEdit;
    return onEdit === null ? null : ({ node, getPos }) => new DiagramView(node, getPos, onEdit);
  },

  addCommands() {
    return {
      pickDiagramKind:
        () =>
        () => {
          const open = this.options.onPickKind;
          if (open === null) return false;
          open();
          return true;
        },
      insertDiagram:
        (source) =>
        ({ tr, dispatch }) => {
          const { $from } = tr.selection;
          if (!$from.parent.isTextblock || $from.depth === 0) return false;
          if (dispatch === undefined) return true;
          const node = this.type.create({ source });
          // 빈 줄이면 그 줄을 바꾸고, 글이 있으면 그 줄 아래에 넣는다
          const empty = $from.parent.content.size === 0;
          const pos = empty ? $from.before() : $from.after();
          if (empty) tr.replaceWith(pos, $from.after(), node);
          else tr.insert(pos, node);
          const after = pos + node.nodeSize;
          if (tr.doc.nodeAt(after)?.type.name !== "paragraph") tr.insert(after, tr.doc.type.schema.nodes["paragraph"]!.create());
          tr.setSelection(TextSelection.create(tr.doc, after + 1));
          const onEdit = this.options.onEdit;
          if (onEdit !== null) queueMicrotask(() => onEdit(pos));
          return true;
        },
      setDiagramSource:
        (pos, source) =>
        ({ tr, dispatch }) => {
          if (tr.doc.nodeAt(pos)?.type.name !== this.name) return false;
          if (dispatch !== undefined) {
            tr.setNodeAttribute(pos, "source", source);
            tr.setSelection(NodeSelection.create(tr.doc, pos));
          }
          return true;
        },
    };
  },
});
