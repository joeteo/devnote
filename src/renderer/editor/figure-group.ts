import { Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/** 한 줄에 놓는 이미지 수의 한계. 넷 이상이면 너무 작아 비교 의미가 없다(설계서 4.3). */
export const MAX_GROUP_SIZE = 3;
/** 이미지 폭에서 좌우 이만큼이 "옆에 놓기" 자리다. */
const EDGE_RATIO = 0.25;

type Side = "left" | "right";

interface DropTarget {
  /** 놓을 자리의 이미지 블록 위치 */
  readonly figurePos: number;
  readonly side: Side;
  /** 표시선을 그릴 화면 좌표 */
  readonly line: { readonly x: number; readonly top: number; readonly height: number };
}

/** 끄는 것이 이미지 블록 하나인가. 그 위치를 돌려준다. */
function draggedFigure(view: EditorView): number | null {
  if (view.dragging === null) return null;
  // 고르지 않고 바로 끈 경우 ProseMirror 는 끄는 블록을 dragging.node 에만 담는다
  const dragged = (view.dragging as { readonly node?: NodeSelection }).node ?? view.state.selection;
  if (!(dragged instanceof NodeSelection) || dragged.node.type.name !== "figure") return null;
  return dragged.from;
}

function groupOf(state: EditorState, figurePos: number): { readonly pos: number; readonly node: ProseMirrorNode } | null {
  const $pos = state.doc.resolve(figurePos);
  const parent = $pos.parent;
  return parent.type.name === "figureGroup" ? { pos: $pos.before(), node: parent } : null;
}

/** 마우스가 다른 이미지의 좌우 가장자리에 있으면 그 자리. */
function dropTargetAt(view: EditorView, event: DragEvent, source: number): DropTarget | null {
  const element = (event.target as Element | null)?.closest?.("figure[data-img]");
  if (!(element instanceof HTMLElement) || !view.dom.contains(element)) return null;
  const figurePos = view.posAtDOM(element, 0) - 1;
  if (figurePos === source || view.state.doc.nodeAt(figurePos)?.type.name !== "figure") return null;
  const image = element.querySelector("img") ?? element;
  const rect = image.getBoundingClientRect();
  const side: Side | null = event.clientX < rect.left + rect.width * EDGE_RATIO ? "left" : event.clientX > rect.right - rect.width * EDGE_RATIO ? "right" : null;
  if (side === null) return null;
  const group = groupOf(view.state, figurePos);
  const sameGroup = group !== null && groupOf(view.state, source)?.pos === group.pos;
  if (group !== null && !sameGroup && group.node.childCount >= MAX_GROUP_SIZE) return null;
  return { figurePos, side, line: { x: side === "left" ? rect.left - 6 : rect.right + 6, top: rect.top, height: rect.height } };
}

/** 끌어 온 이미지를 대상 이미지 옆에 놓는다. 대상이 묶음 안이면 그 묶음에, 아니면 둘을 새 묶음으로 감싼다. */
function placeBeside(tr: Transaction, source: number, target: DropTarget): void {
  const figure = tr.doc.nodeAt(source);
  if (figure === null) return;
  tr.delete(source, source + figure.nodeSize);
  const targetPos = tr.mapping.map(target.figurePos);
  const targetNode = tr.doc.nodeAt(targetPos);
  if (targetNode === null) return;
  const insertAt = target.side === "left" ? targetPos : targetPos + targetNode.nodeSize;
  if (tr.doc.resolve(targetPos).parent.type.name === "figureGroup") {
    tr.insert(insertAt, figure);
  } else {
    const ordered = target.side === "left" ? [figure, targetNode] : [targetNode, figure];
    const group = tr.doc.type.schema.nodes["figureGroup"]?.create(null, ordered);
    if (group !== undefined) tr.replaceWith(targetPos, targetPos + targetNode.nodeSize, group);
  }
}

/** 한 장만 남은 묶음은 풀고, 빈 묶음은 지운다. 끌어내기·지우기·되돌리기 뒤에 돈다. */
function tidyGroups(state: EditorState): Transaction | null {
  const loose: { pos: number; node: ProseMirrorNode }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "figureGroup" && node.childCount < 2) loose.push({ pos, node });
    return node.type.name !== "figureGroup";
  });
  if (loose.length === 0) return null;
  const tr = state.tr;
  for (const { pos, node } of loose.reverse()) {
    const only = node.firstChild;
    if (only === null) tr.delete(pos, pos + node.nodeSize);
    else tr.replaceWith(pos, pos + node.nodeSize, only);
  }
  return tr;
}

const dropKey = new PluginKey("figureGroupDrop");

/**
 * div[data-figgroup] — 이미지 2~3장을 한 줄에 높이를 맞춰 놓는다(폭은 가로세로 비율대로). 캡션은 이미지마다 따로다.
 * 이미지를 다른 이미지의 좌우 가장자리(폭 25%)에 놓으면 묶고, 묶음 밖으로 끌어내면 풀린다.
 */
export const FigureGroup = Node.create({
  name: "figureGroup",
  group: "block",
  // 끌어내는 도중 한 장짜리 묶음이 잠깐 생길 수 있다. 정리는 tidyGroups 가 한다
  content: "figure+",
  isolating: true,

  parseHTML() {
    return [{ tag: "div[data-figgroup]" }];
  },

  renderHTML({ node }) {
    return ["div", { "data-figgroup": String(node.childCount) }, 0];
  },

  addProseMirrorPlugins() {
    let indicator: HTMLDivElement | null = null;
    let target: DropTarget | null = null;
    const hide = (): void => {
      target = null;
      document.body.classList.remove("figure-group-dragging");
      if (indicator !== null) indicator.style.display = "none";
    };
    return [
      new Plugin({
        key: dropKey,
        appendTransaction: (transactions, _old, state) => (transactions.some((tr) => tr.docChanged) ? tidyGroups(state) : null),
        view: () => ({
          destroy: () => {
            indicator?.remove();
            indicator = null;
          },
        }),
        props: {
          handleDOMEvents: {
            dragover: (view, event) => {
              const source = draggedFigure(view);
              target = source === null ? null : dropTargetAt(view, event, source);
              if (target === null) {
                hide();
                return false;
              }
              if (indicator === null) {
                indicator = document.createElement("div");
                indicator.className = "figure-group-indicator";
                document.body.appendChild(indicator);
              }
              // 옆에 놓을 자리에서는 위아래 놓기 표시선(dropcursor)을 감춘다. 표시선이 둘이면 어디에 놓일지 헷갈린다
              document.body.classList.add("figure-group-dragging");
              Object.assign(indicator.style, {
                display: "block",
                left: `${target.line.x - 1.5}px`,
                top: `${target.line.top}px`,
                height: `${target.line.height}px`,
              });
              event.preventDefault();
              return true;
            },
            dragleave: () => {
              hide();
              return false;
            },
            dragend: () => {
              hide();
              return false;
            },
          },
          handleDrop: (view, event) => {
            const source = draggedFigure(view);
            const chosen = source === null ? null : dropTargetAt(view, event, source);
            hide();
            if (source === null || chosen === null) return false;
            event.preventDefault();
            const tr = view.state.tr;
            placeBeside(tr, source, chosen);
            view.dispatch(tr.scrollIntoView());
            view.focus();
            return true;
          },
        },
      }),
    ];
  },
});
