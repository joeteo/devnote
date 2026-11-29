import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { GripVertical, Plus } from "lucide-react";
import { useEffect, useState, type DragEvent, type RefObject } from "react";
import { openBlockMenuAfter } from "./slash-command.js";

interface HandleSpot {
  /** 최상위 블록의 위치 */
  readonly pos: number;
  /** 시트 안에서 첫 줄 가운데의 높이 */
  readonly top: number;
  readonly hovered: boolean;
}

const HANDLE_HEIGHT = 24;

/** y 높이에 있는 최상위 블록. 블록 사이 빈틈이면 null. */
function topBlockAt(editor: Editor, y: number): number | null {
  const contentLeft = editor.view.dom.getBoundingClientRect().left + 2;
  const hit = editor.view.posAtCoords({ left: contentLeft, top: y });
  if (hit === null) return null;
  const pos = hit.inside >= 0 ? hit.inside : hit.pos;
  const $pos = editor.state.doc.resolve(pos);
  if ($pos.depth >= 1) return $pos.before(1);
  return editor.state.doc.nodeAt(pos) === null ? null : pos;
}

function spotOf(editor: Editor, sheet: HTMLElement, pos: number, hovered: boolean): HandleSpot | null {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  const style = window.getComputedStyle(dom);
  const lineHeight = Number.parseFloat(style.lineHeight);
  const firstLine = Number.isFinite(lineHeight) ? Math.min(lineHeight, rect.height) : Math.min(26, rect.height);
  const top = rect.top - sheet.getBoundingClientRect().top + Number.parseFloat(style.paddingTop || "0") + (firstLine - HANDLE_HEIGHT) / 2;
  return { pos, top, hovered };
}

/**
 * 블록 왼쪽 손잡이: `+` 는 아래에 블록을 넣는 메뉴(`/` 와 같은 목록), 점 여섯 개는 끌어서 옮기기.
 * 마우스를 올린 블록에 진하게, 커서가 든 블록에는 옅게 늘 보인다.
 */
export function BlockHandle({ editor, sheetRef }: { readonly editor: Editor; readonly sheetRef: RefObject<HTMLElement | null> }) {
  const [hoverPos, setHoverPos] = useState<number | null>(null);
  const [cursorPos, setCursorPos] = useState<number | null>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet === null) return;
    const onMove = (event: MouseEvent): void => {
      if ((event.target as Element | null)?.closest(".block-handle") !== null) return;
      setHoverPos(topBlockAt(editor, event.clientY));
    };
    const onLeave = (): void => setHoverPos(null);
    const onSelection = (): void => {
      const { $from } = editor.state.selection;
      setCursorPos(editor.isFocused && $from.depth >= 1 ? $from.before(1) : null);
    };
    sheet.addEventListener("mousemove", onMove);
    sheet.addEventListener("mouseleave", onLeave);
    editor.on("selectionUpdate", onSelection);
    editor.on("focus", onSelection);
    editor.on("blur", onSelection);
    editor.on("update", onSelection);
    return () => {
      sheet.removeEventListener("mousemove", onMove);
      sheet.removeEventListener("mouseleave", onLeave);
      editor.off("selectionUpdate", onSelection);
      editor.off("focus", onSelection);
      editor.off("blur", onSelection);
      editor.off("update", onSelection);
    };
  }, [editor, sheetRef]);

  const sheet = sheetRef.current;
  const pos = hoverPos ?? cursorPos;
  const spot = sheet === null || pos === null || editor.isDestroyed ? null : spotOf(editor, sheet, pos, hoverPos !== null);
  if (spot === null) return null;

  const startDrag = (event: DragEvent<HTMLButtonElement>): void => {
    const view = editor.view;
    const blockDom = view.nodeDOM(spot.pos);
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, spot.pos)));
    const slice = view.state.selection.content();
    const { dom, text } = view.serializeForClipboard(slice);
    event.dataTransfer.clearData();
    event.dataTransfer.setData("text/html", dom.innerHTML);
    event.dataTransfer.setData("text/plain", text);
    event.dataTransfer.effectAllowed = "copyMove";
    if (blockDom instanceof HTMLElement) event.dataTransfer.setDragImage(blockDom, 0, 0);
    view.dragging = { slice, move: true };
  };

  return (
    <div className={spot.hovered ? "block-handle hovered" : "block-handle"} style={{ top: spot.top }}>
      <button
        type="button"
        aria-label="블록 추가"
        title="아래에 블록 추가"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openBlockMenuAfter(editor, spot.pos)}
      >
        <Plus size={14} aria-hidden />
      </button>
      <button type="button" aria-label="블록 이동" title="끌어서 옮기기" draggable onDragStart={startDrag} onDragEnd={() => setHoverPos(null)}>
        <GripVertical size={14} aria-hidden />
      </button>
    </div>
  );
}
