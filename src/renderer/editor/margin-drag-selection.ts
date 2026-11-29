import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * 끌어서 고르는 중 마우스가 글 영역 밖(왼쪽 여백·트리, 오른쪽 여백, 글 위아래)으로 나가면
 * 글 영역 가장자리의 같은 높이로 보고 그 줄의 처음·끝까지 고른다.
 * Chromium 은 글 밖 자리를 그 아래 요소 기준으로 계산해, 줄 첫 한두 글자가 빠지거나 끝이 튄다.
 * 마우스 기본 동작이 선택을 바꾼 뒤 같은 프레임(rAF, 그리기 전)에 끝점만 다시 놓는다.
 */
export const MarginDragSelection = Extension.create({
  name: "marginDragSelection",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        view(view) {
          let selecting = false;
          let moved = false;
          let frame = 0;
          let pointer = { x: 0, y: 0 };

          const correctFocus = () => {
            frame = 0;
            if (!selecting || !moved || view.dragging !== null) return;
            const head = clampedPosition(view, pointer.x, pointer.y);
            if (head === null) return;
            const selection = view.dom.ownerDocument.getSelection();
            if (selection === null || selection.anchorNode === null) return;
            const { node, offset } = view.domAtPos(head);
            if (selection.focusNode === node && selection.focusOffset === offset) return;
            selection.extend(node, offset);
          };

          const onMouseDown = (event: MouseEvent) => {
            selecting = event.button === 0 && event.detail === 1 && !event.altKey && !event.ctrlKey && !event.metaKey;
            moved = false;
          };
          const onMouseMove = (event: MouseEvent) => {
            if (!selecting) return;
            if ((event.buttons & 1) === 0) {
              selecting = false;
              return;
            }
            pointer = { x: event.clientX, y: event.clientY };
            moved = true;
            if (frame === 0) frame = requestAnimationFrame(correctFocus);
          };
          const onMouseUp = () => {
            if (frame === 0) correctFocus();
            selecting = false;
          };

          const win = view.dom.ownerDocument.defaultView ?? window;
          view.dom.addEventListener("mousedown", onMouseDown);
          win.addEventListener("mousemove", onMouseMove);
          win.addEventListener("mouseup", onMouseUp, true);
          return {
            destroy() {
              if (frame !== 0) cancelAnimationFrame(frame);
              view.dom.removeEventListener("mousedown", onMouseDown);
              win.removeEventListener("mousemove", onMouseMove);
              win.removeEventListener("mouseup", onMouseUp, true);
            },
          };
        },
      }),
    ];
  },
});

/** 글 영역 밖이면 가장자리로 당긴 자리의 문서 위치. 글 영역 안이면 null(기본 동작에 맡긴다). */
function clampedPosition(view: EditorView, x: number, y: number): number | null {
  const box = view.dom.getBoundingClientRect();
  if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return null;
  if (y < box.top) return firstTextPosition(view);
  if (y > box.bottom) return lastTextPosition(view);
  const left = Math.min(Math.max(x, box.left + 1), box.right - 1);
  return view.posAtCoords({ left, top: y })?.pos ?? null;
}

function firstTextPosition(view: EditorView): number {
  let found: number | null = null;
  view.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.isTextblock) found = pos + 1;
    return found === null;
  });
  return found ?? 0;
}

function lastTextPosition(view: EditorView): number {
  let found = view.state.doc.content.size;
  view.state.doc.descendants((node, pos) => {
    if (node.isTextblock) found = pos + 1 + node.content.size;
    return true;
  });
  return found;
}
