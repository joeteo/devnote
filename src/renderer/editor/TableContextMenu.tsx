import type { Editor } from "@tiptap/core";
import { Check, DecimalsArrowLeft, DecimalsArrowRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { selectedCellSpan } from "./table.js";
import { sortColumnOf, sortableRows, type NumberFormatChange } from "./table-data-commands.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { CELL_ALIGNS, CELL_VERTICAL_ALIGNS, CellBackgroundSwatches, cellFormatOf } from "./table-cell-format.js";
import { VerticalAlignIcon } from "../ui/VerticalAlignIcon.js";
import { focusEditorNow } from "./focus-now.js";
import { editorText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

interface TableContextMenuProps {
  readonly editor: Editor;
  readonly x: number;
  readonly y: number;
  readonly onClose: () => void;
}

/** 표 칸 우클릭 메뉴. 고른 칸(여럿이면 모두)에 적용한다. */
export function TableContextMenu({ editor, x, y, onClose }: TableContextMenuProps) {
  useRestoreFocus();
  const text = editorText();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  // 창 밖으로 나가지 않게 당긴다
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (menu === null) return;
    const { width, height } = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    });
  }, [x, y]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    if (event.key === "Escape") {
      onClose();
      focusEditorNow(editor);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(current + step + buttons.length) % buttons.length]?.focus();
  };

  const run = (command: (editor: Editor) => void) => () => {
    onClose();
    command(editor);
    focusEditorNow(editor);
  };

  const { align: currentAlign, valign: currentVerticalAlign, background: currentBackground } = cellFormatOf(editor);
  const span = selectedCellSpan(editor.state);
  const headerRow = firstRowIsHeader(editor);

  const cellAttributes = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  const canSort = sortableRows(editor.state) !== null;
  const sortColumn = sortColumnOf(editor.state);
  // 긴 머리글은 줄여 메뉴 폭을 지킨다
  const sortName = sortColumn === null ? "" : sortColumn.header === null ? text.sortColumn(sortColumn.letters) : sortColumn.header.length > 16 ? `${sortColumn.header.slice(0, 15)}…` : sortColumn.header;

  /** reason: 못 쓸 때 마우스를 올리면 보일 까닭(흐린 항목도 툴팁이 뜨게 disabled 대신 aria-disabled) */
  const item = (
    label: string,
    command: (editor: Editor) => void,
    options: { danger?: boolean; enabled?: boolean; reason?: string; shortcut?: string } = {},
  ) => {
    const explained = options.enabled === false && options.reason !== undefined;
    return (
      <button
        type="button"
        role="menuitem"
        className={options.danger === true ? "table-menu-item danger" : "table-menu-item"}
        disabled={options.enabled === false && !explained}
        aria-disabled={explained ? true : undefined}
        title={explained ? options.reason : undefined}
        onClick={explained ? undefined : run(command)}
      >
        {label}
        {options.shortcut !== undefined && <span className="table-menu-shortcut">{shortcutLabel(options.shortcut)}</span>}
      </button>
    );
  };

  const numberChoice = (change: NumberFormatChange, label: string, icon: ReactNode, checked?: boolean) => (
    <button
      key={change}
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      aria-label={label}
      title={label}
      className={checked === true ? "table-menu-icon active" : "table-menu-icon"}
      onClick={run((e) => e.chain().changeNumberFormat(change).run())}
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={menuRef}
      className="table-menu"
      role="menu"
      aria-label={text.table}
      style={position}
      onKeyDown={onKeyDown}
      onMouseDown={(event) => event.preventDefault()}
    >
      {item(text.insertRowAbove(span.rows), (e) => e.chain().insertRows("above").run())}
      {item(text.insertRowBelow(span.rows), (e) => e.chain().insertRows("below").run())}
      {item(text.insertColumnLeft(span.columns), (e) => e.chain().insertColumns("left").run())}
      {item(text.insertColumnRight(span.columns), (e) => e.chain().insertColumns("right").run())}
      <div className="table-menu-divider" />
      {item(text.mergeCells, (e) => e.chain().mergeCells().run(), { enabled: editor.can().mergeCells() })}
      {item(text.splitCell, (e) => e.chain().splitCell().run(), { enabled: editor.can().splitCell() })}
      <div className="table-menu-divider" />
      {item(text.sortAscending(sortName), (e) => e.chain().sortRows("ascending").run(), { enabled: canSort, reason: text.sortUnavailable })}
      {item(text.sortDescending(sortName), (e) => e.chain().sortRows("descending").run(), { enabled: canSort, reason: text.sortUnavailable })}
      <div className="table-menu-divider" />
      <div className="table-menu-row" role="group" aria-label={text.alignment}>
        <span className="table-menu-label">{text.alignment}</span>
        {CELL_ALIGNS.map((choice) => (
          <button
            key={choice.label}
            type="button"
            role="menuitemradio"
            aria-checked={choice.align === currentAlign}
            aria-label={text[choice.label]}
            title={text[choice.label]}
            className={choice.align === currentAlign ? "table-menu-icon active" : "table-menu-icon"}
            onClick={run((e) => e.chain().setCellAttribute("align", choice.align).run())}
          >
            {choice.icon}
          </button>
        ))}
      </div>
      <div className="table-menu-row" role="group" aria-label={text.verticalAlignment}>
        <span className="table-menu-label">{text.verticalAlignment}</span>
        {CELL_VERTICAL_ALIGNS.map((choice) => (
          <button
            key={choice.label}
            type="button"
            role="menuitemradio"
            aria-checked={choice.valign === currentVerticalAlign}
            aria-label={text[choice.label]}
            title={text[choice.label]}
            className={choice.valign === currentVerticalAlign ? "table-menu-icon active" : "table-menu-icon"}
            onClick={run((e) => e.chain().setCellAttribute("valign", choice.valign).run())}
          >
            <VerticalAlignIcon at={choice.at} />
          </button>
        ))}
      </div>
      <div className="table-menu-row colors" role="group" aria-label={text.cellBackgroundColor}>
        <span className="table-menu-label">{text.cellBackground}</span>
        <CellBackgroundSwatches current={currentBackground} onPick={(color) => run((e) => e.chain().setCellBackground(color).run())()} />
      </div>
      <div className="table-menu-row" role="group" aria-label={text.numberFormat}>
        <span className="table-menu-label">{text.numberFormat}</span>
        {numberChoice("comma", text.thousandsSeparator, <span className="table-menu-glyph">,</span>, cellAttributes["comma"] === "on")}
        {numberChoice("fewerDecimals", text.fewerDecimals, <DecimalsArrowLeft size={14} aria-hidden />)}
        {numberChoice("moreDecimals", text.moreDecimals, <DecimalsArrowRight size={14} aria-hidden />)}
        {numberChoice("hex", text.hexadecimal, <span className="table-menu-glyph">0x</span>, cellAttributes["hex"] === "on")}
      </div>
      {item(text.fillDown, (e) => e.chain().fillDown().run(), { enabled: editor.can().fillDown(), shortcut: "Ctrl+D" })}
      <div className="table-menu-divider" />
      <button type="button" role="menuitemcheckbox" aria-checked={headerRow} className="table-menu-item" onClick={run((e) => e.chain().toggleHeaderRow().run())}>
        {text.headerRow}
        {headerRow && <Check size={14} aria-hidden />}
      </button>
      <div className="table-menu-divider" />
      {item(text.deleteRow, (e) => e.chain().deleteRows().run())}
      {item(text.deleteColumn, (e) => e.chain().deleteColumns().run())}
      {item(text.deleteTable, (e) => e.chain().deleteTable().run(), { danger: true })}
    </div>
  );
}

/**
 * 우클릭이 표 칸 위면 메뉴를 열 자리를 돌려준다. 고른 칸 밖을 눌렀으면 그 칸으로 커서를 옮긴다.
 * 표 밖이면 null 이라 기본 메뉴가 뜬다.
 */
export function tableMenuAnchor(editor: Editor, event: MouseEvent): { x: number; y: number } | null {
  const cell = (event.target as Element | null)?.closest("td, th");
  if (cell === null || cell === undefined || !editor.view.dom.contains(cell)) return null;
  if (!cell.classList.contains("selectedCell")) {
    const hit = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (hit !== null) editor.commands.setTextSelection(hit.pos);
  }
  return { x: event.clientX, y: event.clientY };
}

function firstRowIsHeader(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name !== "table") continue;
    const firstRow = node.firstChild;
    if (firstRow === null || firstRow.childCount === 0) return false;
    let allHeaders = true;
    firstRow.forEach((cell) => {
      if (cell.type.name !== "tableHeader") allHeaders = false;
    });
    return allHeaders;
  }
  return false;
}
