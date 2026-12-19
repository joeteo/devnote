import type { EditorView } from "@tiptap/pm/view";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";

/**
 * 표 칸 누르기. 칸 여백(글 아래·오른쪽 끝)을 눌러도 그 칸에 커서를 둔다 — 브라우저는 누르는 순간 그 자리를 다음 칸으로 읽는다.
 * Ctrl+클릭(macOS Cmd+클릭)이나 세 번 누르기는 그 칸 하나를 고른다(여러 칸은 끌기·Shift+클릭). 링크 글자 위 Ctrl+클릭은 링크 열기다.
 * 칸째로 고른 상태에서 칸을 누르면 그 자리에 커서를 두고, 끌면 내용을 옮기지 않고 여러 칸 고르기로 잇는다(스프레드시트처럼).
 * 칸 여백을 세 번 눌러도 고르도록 누르는 순간에 받는다 —
 * 편집기의 세 번 누르기 처리는 글자 자리를 찾지 못하는 여백에서는 불리지 않는다.
 */
export function tablePointer(): Plugin {
  return new Plugin({
    key: new PluginKey("tablePointer"),
    props: {
      handleDOMEvents: {
        // 고른 글을 끄는 dragstart 의 target 은 글자 노드라 칸을 찾지 않고 고른 상태만 본다
        dragstart(view, event) {
          if (!(view.state.selection instanceof CellSelection)) return false;
          event.preventDefault();
          return true;
        },
        mousedown(view, event) {
          if (event.button !== 0 || event.shiftKey) return false;
          const cell = cellOf(view, event);
          if (cell === null) return false;
          const modified = event.ctrlKey || event.metaKey;
          if (modified && event.target instanceof Element && event.target.closest("a[href]") !== null) return false;
          if (modified || event.detail === 3) {
            event.preventDefault();
            view.dispatch(view.state.tr.setSelection(CellSelection.create(view.state.doc, cell.before)));
            view.focus();
            return true;
          }
          // 글자가 아닌 칸 여백, 또는 칸째로 고른 상태에서 한 번 누를 때만. 끌어서 여러 칸 고르기는 표 플러그인이 mousemove 로 이어 간다.
          // 칸째로 고른 상태에서 기본 동작을 두면 브라우저가 고른 글을 끌기 시작해 표 플러그인의 고르기가 멈춘다
          if (event.detail !== 1 || (event.target !== cell.element && !(view.state.selection instanceof CellSelection))) return false;
          event.preventDefault();
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, caretIn(view, cell, event))));
          view.focus();
          return true;
        },
      },
    },
  });
}

interface CellTarget {
  readonly element: HTMLElement;
  /** 칸 노드 앞 위치 */
  readonly before: number;
  /** 칸 안 처음·끝 */
  readonly from: number;
  readonly to: number;
}

function cellOf(view: EditorView, event: MouseEvent): CellTarget | null {
  const element = event.target instanceof Element ? event.target.closest("td, th") : null;
  if (!(element instanceof HTMLElement) || !view.dom.contains(element)) return null;
  const inside = view.state.doc.resolve(view.posAtDOM(element, 0));
  const role = inside.parent.type.spec["tableRole"];
  if (role !== "cell" && role !== "header_cell") return null;
  return { element, before: inside.before(), from: inside.start(), to: inside.end() };
}

/** 누른 자리에서 가장 가까운 칸 안 글자 자리 */
function caretIn(view: EditorView, cell: CellTarget, event: MouseEvent): number {
  const paragraphs = Array.from(cell.element.children).filter((child) => child.tagName === "P");
  const nearest = paragraphs.reduce<{ rect: DOMRect; distance: number } | null>((best, paragraph) => {
    const rect = paragraph.getBoundingClientRect();
    const distance = event.clientY < rect.top ? rect.top - event.clientY : Math.max(0, event.clientY - rect.bottom);
    return best === null || distance < best.distance ? { rect, distance } : best;
  }, null);
  if (nearest !== null) {
    const { rect } = nearest;
    const left = Math.min(Math.max(event.clientX, rect.left + 1), rect.right - 1);
    const top = Math.min(Math.max(event.clientY, rect.top + 1), rect.bottom - 1);
    const hit = view.posAtCoords({ left, top });
    if (hit !== null && hit.pos >= cell.from && hit.pos <= cell.to) return hit.pos;
  }
  return cell.to - 1;
}
