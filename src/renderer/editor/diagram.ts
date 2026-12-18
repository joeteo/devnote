import { Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { createDiagramId } from "@shared/vault-model/index.js";
import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import type { EditorView, NodeView, ViewMutationRecord } from "@tiptap/pm/view";
import { renderDiagram } from "../diagram/diagram-render.js";
import { leaveCaptionBelow } from "./figure-caption.js";
import { addResizeHandles, displayWidthOf, isResizeHandleEvent, setDisplayWidth } from "./figure-resize.js";
import { editorText } from "./messages/index.js";

/**
 * 다이어그램(설계서 4.4절). 저장 형식은 figure[data-diagram=엔진]>pre>code[data-lang=엔진]+figcaption 이고
 * 코드가 정본이다. 엔진(mermaid·wavedrom)은 코드가 정한다. 블록 내용이 곧 캡션이다. 그림은 보일 때 그린다.
 */

export interface DiagramOptions {
  /** 편집 화면을 연다. 고칠 수 없는 편집기에서는 null. */
  readonly onEdit: ((pos: number) => void) | null;
  /** 화면에 그리는 편집기인가(읽기 전용 미리보기 포함). 아니면 코드 그대로 둔다 */
  readonly drawn: boolean;
  /** 종류 고르기 창을 연다. 화면이 없는 편집기에서는 null. */
  readonly onPickKind: (() => void) | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    diagram: {
      /** 종류 고르기 창을 연다. 고르면 편집 화면이 열리고, [완료]할 때 insertDiagram 으로 넣는다. */
      pickDiagramKind: () => ReturnType;
      /** 커서 자리에 다이어그램을 넣는다. */
      insertDiagram: (source: string) => ReturnType;
      /** pos 의 다이어그램 코드를 바꾼다. */
      setDiagramSource: (pos: number, source: string) => ReturnType;
    };
  }
}

/**
 * 다이어그램마다 ID 하나(설계서 4.4절). 없거나(예전 노트·새로 넣은 것) 앞의 것과 겹치면(복사해 붙인 것) 새로 준다.
 * 잘라 붙이면 원래 것이 사라지므로 ID 가 그대로 간다.
 */
function withUniqueDiagramIds(state: EditorState, name: string): Transaction | null {
  const seen = new Set<string>();
  let tr: Transaction | null = null;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== name) return true;
    const id = node.attrs["id"] as string | null;
    if (id !== null && !seen.has(id)) {
      seen.add(id);
      return false;
    }
    const fresh = createDiagramId();
    seen.add(fresh);
    tr = (tr ?? state.tr).setNodeAttribute(pos, "id", fresh);
    return false;
  });
  if (tr !== null) (tr as Transaction).setMeta("addToHistory", false);
  return tr;
}

class DiagramView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  /** 그림을 담는 흰 카드 */
  private readonly frame: HTMLElement;
  private shownSource: string | null = null;
  private destroyed = false;

  constructor(
    private node: ProseMirrorNode,
    private readonly getPos: () => number | undefined,
    onEdit: ((pos: number) => void) | null,
    private readonly commitWidth: (pos: number, width: number | null) => void,
  ) {
    this.dom = document.createElement("figure");
    // 카드와 크기 손잡이를 담는 틀. 표시 폭은 이 틀에 준다(이미지와 같다)
    const sizer = document.createElement("div");
    sizer.className = "figure-frame";
    sizer.contentEditable = "false";
    this.frame = document.createElement("div");
    this.frame.className = "diagram-frame";
    sizer.append(this.frame);
    this.contentDOM = document.createElement("figcaption");
    this.contentDOM.dataset["placeholder"] = editorText().captionPlaceholder;
    this.dom.append(sizer, this.contentDOM);
    // 고칠 수 있을 때만 크기 손잡이와 편집 화면을 둔다(버전 기록 미리보기는 보기만 한다)
    if (onEdit !== null) this.addEditing(sizer, onEdit);
    this.refresh();
  }

  private addEditing(sizer: HTMLElement, onEdit: (pos: number) => void): void {
    addResizeHandles({
      figure: this.dom,
      frame: sizer,
      originalWidth: () => this.originalWidth(),
      displayWidth: () => displayWidthOf(this.node.attrs["displayWidth"]),
      commit: (width) => {
        const pos = this.getPos();
        if (pos !== undefined && this.node.attrs["displayWidth"] !== width) this.commitWidth(pos, width);
      },
    });
    this.frame.addEventListener("dblclick", (event) => {
      event.preventDefault();
      const pos = this.getPos();
      if (pos !== undefined) onEdit(pos);
    });
  }

  /** 크기를 정하지 않았을 때 카드 폭: 그린 크기 + 카드 여백 */
  private originalWidth(): number {
    const drawn = this.frame.querySelector("svg")?.viewBox.baseVal?.width ?? 0;
    if (drawn <= 0) return this.frame.getBoundingClientRect().width;
    const style = getComputedStyle(this.frame);
    return drawn + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  }

  private refresh(): void {
    this.dom.classList.toggle("has-caption", this.node.content.size > 0);
    setDisplayWidth(this.dom, displayWidthOf(this.node.attrs["displayWidth"]));
    const source = this.node.attrs["source"] as string;
    this.dom.setAttribute("data-diagram", diagramEngineOf(source));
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
      title.textContent = editorText().diagramRenderFailed;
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
    if (isResizeHandleEvent(event)) return true;
    if (!(event.target instanceof globalThis.Node)) return false;
    // 캡션 안 누르기는 편집기가 받지 않는다. 받으면 블록을 끌 수 있게 해(draggable) 끌기가 글 고르기가 되지 않는다
    if (event.type === "mousedown" && this.contentDOM.contains(event.target)) return true;
    return event.type === "dblclick" && this.frame.contains(event.target);
  }

  destroy(): void {
    this.destroyed = true;
  }
}

/** 다이어그램 그림 위를 누른 것이면 그 블록을 고른다 */
function selectDiagramAt(view: EditorView, node: ProseMirrorNode, nodePos: number, event: MouseEvent): boolean {
  if (node.type.name !== "diagram" || !(event.target instanceof Element) || event.target.closest(".diagram-frame") === null) return false;
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
  return true;
}

export const Diagram = Node.create<DiagramOptions>({
  name: "diagram",
  group: "block",
  content: "inline*",
  draggable: true,
  isolating: true,
  defining: true,

  addOptions() {
    return { onEdit: null, onPickKind: null, drawn: false };
  },

  addAttributes() {
    const assignIds = this.options.onEdit !== null;
    return {
      id: {
        default: null,
        // 화면 편집기는 읽을 때 없는 ID 를 채운다. 저장할 때 그 ID 가 파일에 들어간다(열기만 해서는 파일을 바꾸지 않는다)
        parseHTML: (element: HTMLElement) => element.getAttribute("data-id") ?? (assignIds ? createDiagramId() : null),
        renderHTML: (attributes: Record<string, unknown>) => (attributes["id"] === null ? {} : { "data-id": String(attributes["id"]) }),
      },
      source: {
        default: "",
        parseHTML: (element: HTMLElement) => element.querySelector("pre > code")?.textContent ?? "",
        rendered: false,
      },
      displayWidth: {
        default: null,
        parseHTML: (element: HTMLElement) => displayWidthOf(element.getAttribute("data-width")),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes["displayWidth"] === null ? {} : { "data-width": String(attributes["displayWidth"]) },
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

  renderHTML({ node, HTMLAttributes }) {
    const source = node.attrs["source"] as string;
    const engine = diagramEngineOf(source);
    return [
      "figure",
      { "data-diagram": engine, ...HTMLAttributes },
      ["pre", ["code", { "data-lang": engine }, source]],
      ["figcaption", 0],
    ];
  },

  addNodeView() {
    const onEdit = this.options.onEdit;
    if (!this.options.drawn && onEdit === null) return null;
    return ({ node, getPos, editor }) =>
      new DiagramView(node, getPos, onEdit, (pos, width) => {
        if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "displayWidth", width));
      });
  },

  addProseMirrorPlugins() {
    const name = this.name;
    return [
      new Plugin({
        appendTransaction: (transactions, _previous, state) => (transactions.some((tr) => tr.docChanged) ? withUniqueDiagramIds(state, name) : null),
        props: {
          // 그림을 누르면 블록을 고른다. 캡션 안을 누르면 글 커서.
          // ProseMirror 는 자기 기준(0.5초 안·가까운 자리)으로 두 번·세 번 누르기를 판정해, 크기 손잡이 끌기처럼
          // 편집기가 보지 못한 동작 뒤의 한 번 누르기도 두 번 누르기로 본다. 그림 위는 몇 번째 누르기든 고른다
          // (편집 화면 열기는 브라우저의 dblclick 이 한다)
          handleClickOn: (view, _pos, node, nodePos, event) => selectDiagramAt(view, node, nodePos, event),
          handleDoubleClickOn: (view, _pos, node, nodePos, event) => selectDiagramAt(view, node, nodePos, event),
          handleTripleClickOn: (view, _pos, node, nodePos, event) => selectDiagramAt(view, node, nodePos, event),
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      // 캡션에서 Enter: 다이어그램 아래에 새 문단
      Enter: () => leaveCaptionBelow(this.editor, this.name),
    };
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
