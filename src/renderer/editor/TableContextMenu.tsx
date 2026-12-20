import type { Editor } from "@tiptap/core";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import { Check } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { selectedCellSpan } from "./table.js";
import { sortableRows } from "./table-data-commands.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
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

  const span = selectedCellSpan(editor.state);
  const headerRow = firstRowIsHeader(editor);

  const canSort = sortableRows(editor.state) !== null;
  const canMerge = editor.can().mergeCells();
  const showSplit = !canMerge && editor.can().splitCell();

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
      {item(text.sortAscending, (e) => e.chain().sortRows("ascending").run(), { enabled: canSort, reason: text.sortUnavailable })}
      {item(text.sortDescending, (e) => e.chain().sortRows("descending").run(), { enabled: canSort, reason: text.sortUnavailable })}
      <div className="table-menu-divider" />
      {item(text.fillDown, (e) => e.chain().fillDown().run(), { enabled: editor.can().fillDown(), shortcut: "Ctrl+D" })}
      <div className="table-menu-divider" />
      {showSplit
        ? item(text.splitCell, (e) => e.chain().splitCell().run())
        : item(text.mergeCells, (e) => e.chain().mergeCells().run(), { enabled: canMerge, reason: text.mergeUnavailable })}
      {item(text.equalizeColumns, (e) => e.chain().equalizeColumns().run(), { enabled: editor.can().equalizeColumns(), reason: text.equalizeUnavailable })}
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
 * 우클릭이 표 칸 위면 메뉴를 열 자리를 돌려준다. 고른 칸 밖을 눌렀으면 그 칸을 칸째로 고른다(스프레드시트처럼).
 * 칸을 고르면 칸 서식 막대가 떠서 한 칸에도 맞춤·배경·숫자 서식을 입힌다. 표 밖이면 null 이라 기본 메뉴가 뜬다.
 */
export function tableMenuAnchor(editor: Editor, event: MouseEvent): { x: number; y: number } | null {
  const cell = (event.target as Element | null)?.closest("td, th");
  if (cell === null || cell === undefined || !editor.view.dom.contains(cell)) return null;
  if (!cell.classList.contains("selectedCell")) {
    const $cell = cellAround(editor.state.doc.resolve(editor.view.posAtDOM(cell, 0)));
    if ($cell !== null) editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, $cell.pos)));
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
