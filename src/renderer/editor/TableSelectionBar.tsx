import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { ChevronDown, Columns3, DecimalsArrowLeft, DecimalsArrowRight, PaintBucket, TableCellsMerge, TableCellsSplit } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CELL_ALIGNS, CELL_VERTICAL_ALIGNS, CellBackgroundSwatches, cellFormatOf } from "./table-cell-format.js";
import { CellConditionEditor } from "./CellConditionEditor.js";
import type { NumberFormatChange } from "./table-data-commands.js";
import { HexDigitsIcon } from "../ui/HexDigitsIcon.js";
import { VerticalAlignIcon } from "../ui/VerticalAlignIcon.js";
import { focusEditorNow } from "./focus-now.js";
import { editorText } from "./messages/index.js";

/** 막대와 고른 영역 사이 */
const GAP = 6;
/** editor.css .table-bar 높이와 같다 */
const BAR_HEIGHT = 32;

/** 고른 칸 영역(시트 기준)과 그 위에 보이는 여유 */
interface SelectionBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly roomAbove: number;
}

function scrollParentOf(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}

function selectionBox(editor: Editor, sheet: HTMLElement, viewport: HTMLElement | null): SelectionBox | null {
  const selection = editor.state.selection;
  if (!(selection instanceof CellSelection)) return null;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  selection.forEachCell((_cell, pos) => {
    const dom = editor.view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return;
    const rect = dom.getBoundingClientRect();
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  });
  if (right === -Infinity) return null;
  const sheetRect = sheet.getBoundingClientRect();
  const visibleTop = viewport === null ? 0 : viewport.getBoundingClientRect().top;
  return { left: left - sheetRect.left, right: right - sheetRect.left, top: top - sheetRect.top, bottom: bottom - sheetRect.top, roomAbove: top - visibleTop };
}

/**
 * 표 칸을 칸째로 고르면(끌기·Shift·우클릭, 한 칸도) 고른 영역 가운데 위에 칸 서식 막대를 띄운다:
 * 배경색 · 가로 맞춤 · 세로 맞춤 · 숫자 서식(쉼표·소수 자리·16진수) · 셀 합치기(나누기)·열 너비 같게. 끌어 고르는 동안은 숨긴다
 */
export function TableSelectionBar({
  editor,
  sheetRef,
  readOnly,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly readOnly: boolean;
}) {
  const [box, setBox] = useState<SelectionBox | null>(null);
  const [dragging, setDragging] = useState(false);
  const [colorsOpen, setColorsOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet === null) return;
    const viewport = scrollParentOf(sheet);
    const update = (): void => {
      const next = selectionBox(editor, sheet, viewport);
      setBox(next);
      if (next === null) setColorsOpen(false);
    };
    // 표 칸을 누를 때만: 다른 곳을 누를 때 다시 그리면 이미지 고르기가 끊긴다
    const onPointerDown = (event: PointerEvent): void => {
      if (event.button === 0 && event.target instanceof Element && event.target.closest("td, th") !== null) setDragging(true);
    };
    const onPointerUp = (): void => setDragging(false);
    update();
    editor.on("transaction", update);
    viewport?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    editor.view.dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("blur", onPointerUp);
    return () => {
      editor.off("transaction", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      editor.view.dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("blur", onPointerUp);
    };
  }, [editor, sheetRef]);

  useEffect(() => {
    if (!colorsOpen) return;
    const onDown = (event: MouseEvent): void => {
      if (!(event.target instanceof Node) || barRef.current?.contains(event.target) !== true) setColorsOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setColorsOpen(false);
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [colorsOpen]);

  // 고른 영역 가운데 위에 두고, 시트 양옆 밖으로 나가지 않게 한다
  useLayoutEffect(() => {
    const bar = barRef.current;
    const sheet = sheetRef.current;
    if (bar === null || sheet === null || box === null) return;
    const centered = (box.left + box.right - bar.offsetWidth) / 2;
    bar.style.left = `${Math.max(0, Math.min(centered, sheet.clientWidth - bar.offsetWidth))}px`;
  });

  if (box === null || dragging || readOnly) return null;
  const text = editorText();
  const format = cellFormatOf(editor);
  const canMerge = editor.can().mergeCells();
  const showSplit = !canMerge && editor.can().splitCell();
  const below = box.roomAbove < BAR_HEIGHT + GAP;
  const top = below ? box.bottom + GAP : box.top - GAP - BAR_HEIGHT;
  const apply = (command: (editor: Editor) => void): void => {
    command(editor);
    focusEditorNow(editor);
  };
  const cellAttributes = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  // 16진수 칸에서는 소수 자리 단추가 16진수 자리 수를 늘리고 줄인다
  const hexCells = cellAttributes["hex"] === "on";
  const numberChoice = (change: NumberFormatChange, label: string, icon: ReactNode, pressed?: boolean) => (
    <button
      key={change}
      type="button"
      className={pressed === true ? "table-bar-button active" : "table-bar-button"}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={() => apply((e) => e.chain().changeNumberFormat(change).run())}
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={barRef}
      className="table-bar"
      role="toolbar"
      aria-label={text.cellFormatBar}
      style={{ top }}
      onMouseDown={(event) => {
        // 조건 값 칸은 눌러 글을 쳐야 한다
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      <button
        type="button"
        className="table-bar-button colors"
        aria-label={text.cellBackgroundColor}
        title={text.cellBackgroundColor}
        aria-haspopup="menu"
        aria-expanded={colorsOpen}
        onClick={() => setColorsOpen((open) => !open)}
      >
        <PaintBucket size={15} aria-hidden />
        <ChevronDown size={12} aria-hidden />
      </button>
      <span className="table-bar-divider" aria-hidden />
      {CELL_ALIGNS.map((choice) => (
        <button
          key={choice.label}
          type="button"
          className={choice.align === format.align ? "table-bar-button active" : "table-bar-button"}
          aria-label={text[choice.label]}
          aria-pressed={choice.align === format.align}
          title={text[choice.label]}
          onClick={() => apply((e) => e.chain().setCellAttribute("align", choice.align).run())}
        >
          {choice.icon}
        </button>
      ))}
      <span className="table-bar-divider" aria-hidden />
      {CELL_VERTICAL_ALIGNS.map((choice) => (
        <button
          key={choice.label}
          type="button"
          className={choice.valign === format.valign ? "table-bar-button active" : "table-bar-button"}
          aria-label={text[choice.label]}
          aria-pressed={choice.valign === format.valign}
          title={text[choice.label]}
          onClick={() => apply((e) => e.chain().setCellAttribute("valign", choice.valign).run())}
        >
          <VerticalAlignIcon at={choice.at} />
        </button>
      ))}
      <span className="table-bar-divider" aria-hidden />
      {numberChoice("comma", text.thousandsSeparator, <span className="table-bar-glyph">,</span>, cellAttributes["comma"] === "on")}
      {hexCells
        ? numberChoice("fewerDecimals", text.fewerHexDigits, <HexDigitsIcon more={false} />)
        : numberChoice("fewerDecimals", text.fewerDecimals, <DecimalsArrowLeft size={15} aria-hidden />)}
      {hexCells
        ? numberChoice("moreDecimals", text.moreHexDigits, <HexDigitsIcon more />)
        : numberChoice("moreDecimals", text.moreDecimals, <DecimalsArrowRight size={15} aria-hidden />)}
      <span className="table-bar-divider" aria-hidden />
      {numberChoice("hex", text.hexadecimal, <span className="table-bar-glyph">0x</span>, cellAttributes["hex"] === "on")}
      <span className="table-bar-divider" aria-hidden />
      {showSplit ? (
        <button
          type="button"
          className="table-bar-button"
          aria-label={text.splitCell}
          title={text.splitCell}
          onClick={() => apply((e) => e.chain().splitCell().run())}
        >
          <TableCellsSplit size={15} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          className="table-bar-button"
          aria-label={text.mergeCells}
          title={text.mergeCells}
          disabled={!canMerge}
          onClick={() => apply((e) => e.chain().mergeCells().run())}
        >
          <TableCellsMerge size={15} aria-hidden />
        </button>
      )}
      <button
        type="button"
        className="table-bar-button"
        aria-label={text.equalizeColumns}
        title={text.equalizeColumns}
        disabled={!editor.can().equalizeColumns()}
        onClick={() => apply((e) => e.chain().equalizeColumns().run())}
      >
        <Columns3 size={15} aria-hidden />
      </button>
      {colorsOpen && (
        <div className="table-bar-panel" role="menu" aria-label={text.cellBackgroundColor}>
          <CellBackgroundSwatches
            current={format.background}
            onPick={(color) => {
              setColorsOpen(false);
              apply((e) => e.chain().setCellBackground(color).run());
            }}
          />
          <CellConditionEditor
            editor={editor}
            onDone={() => {
              setColorsOpen(false);
              focusEditorNow(editor);
            }}
          />
        </div>
      )}
    </div>
  );
}
