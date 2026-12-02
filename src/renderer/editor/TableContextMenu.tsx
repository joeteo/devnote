import type { Editor } from "@tiptap/core";
import { AlignCenter, AlignLeft, AlignRight, Check } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { BlockAlignment } from "./extensions.js";
import type { CellBackground, CellVerticalAlign } from "./table.js";
import { VerticalAlignIcon } from "../ui/VerticalAlignIcon.js";
import { HIGHLIGHT_CHOICES } from "./text-format.js";
import { focusEditorNow } from "./focus-now.js";

interface TableContextMenuProps {
  readonly editor: Editor;
  readonly x: number;
  readonly y: number;
  readonly onClose: () => void;
}

const ALIGNS: readonly { readonly align: BlockAlignment | null; readonly name: string; readonly icon: ReactNode }[] = [
  { align: null, name: "왼쪽 정렬", icon: <AlignLeft size={14} aria-hidden /> },
  { align: "center", name: "가운데 정렬", icon: <AlignCenter size={14} aria-hidden /> },
  { align: "right", name: "오른쪽 정렬", icon: <AlignRight size={14} aria-hidden /> },
];

const VERTICAL_ALIGNS: readonly { readonly valign: CellVerticalAlign | null; readonly name: string; readonly at: "top" | "middle" | "bottom" }[] = [
  { valign: null, name: "위쪽 맞춤", at: "top" },
  { valign: "middle", name: "가운데 맞춤", at: "middle" },
  { valign: "bottom", name: "아래쪽 맞춤", at: "bottom" },
];

/** 표 칸 우클릭 메뉴. 고른 칸(여럿이면 모두)에 적용한다. */
export function TableContextMenu({ editor, x, y, onClose }: TableContextMenuProps) {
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

  const cell = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  const currentAlign = (cell["align"] as BlockAlignment | null | undefined) ?? null;
  const currentVerticalAlign = (cell["valign"] as CellVerticalAlign | null | undefined) ?? null;
  const currentBackground = (cell["background"] as CellBackground | null | undefined) ?? null;
  const headerRow = firstRowIsHeader(editor);

  const item = (label: string, command: (editor: Editor) => void, options: { danger?: boolean; enabled?: boolean } = {}) => (
    <button
      type="button"
      role="menuitem"
      className={options.danger === true ? "table-menu-item danger" : "table-menu-item"}
      disabled={options.enabled === false}
      onClick={run(command)}
    >
      {label}
    </button>
  );

  return (
    <div
      ref={menuRef}
      className="table-menu"
      role="menu"
      aria-label="표"
      style={position}
      onKeyDown={onKeyDown}
      onMouseDown={(event) => event.preventDefault()}
    >
      {item("위에 행 추가", (e) => e.chain().addRowBefore().run())}
      {item("아래에 행 추가", (e) => e.chain().addRowAfter().run())}
      {item("왼쪽에 열 추가", (e) => e.chain().addColumnBefore().run())}
      {item("오른쪽에 열 추가", (e) => e.chain().addColumnAfter().run())}
      <div className="table-menu-divider" />
      {item("셀 합치기", (e) => e.chain().mergeCells().run(), { enabled: editor.can().mergeCells() })}
      {item("셀 나누기", (e) => e.chain().splitCell().run(), { enabled: editor.can().splitCell() })}
      <div className="table-menu-divider" />
      <div className="table-menu-row" role="group" aria-label="정렬">
        <span className="table-menu-label">정렬</span>
        {ALIGNS.map((choice) => (
          <button
            key={choice.name}
            type="button"
            role="menuitemradio"
            aria-checked={choice.align === currentAlign}
            aria-label={choice.name}
            title={choice.name}
            className={choice.align === currentAlign ? "table-menu-icon active" : "table-menu-icon"}
            onClick={run((e) => e.chain().setCellAttribute("align", choice.align).run())}
          >
            {choice.icon}
          </button>
        ))}
      </div>
      <div className="table-menu-row" role="group" aria-label="맞춤">
        <span className="table-menu-label">맞춤</span>
        {VERTICAL_ALIGNS.map((choice) => (
          <button
            key={choice.name}
            type="button"
            role="menuitemradio"
            aria-checked={choice.valign === currentVerticalAlign}
            aria-label={choice.name}
            title={choice.name}
            className={choice.valign === currentVerticalAlign ? "table-menu-icon active" : "table-menu-icon"}
            onClick={run((e) => e.chain().setCellAttribute("valign", choice.valign).run())}
          >
            <VerticalAlignIcon at={choice.at} />
          </button>
        ))}
      </div>
      <div className="table-menu-row colors" role="group" aria-label="배경색">
        <span className="table-menu-label">배경</span>
        <div className="table-menu-swatches">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={currentBackground === null}
          aria-label="배경 없음"
          title="없음"
          className={currentBackground === null ? "table-menu-swatch none active" : "table-menu-swatch none"}
          onClick={run((e) => e.chain().setCellBackground(null).run())}
        />
        {HIGHLIGHT_CHOICES.map((choice) => (
          <button
            key={choice.color}
            type="button"
            role="menuitemradio"
            aria-checked={choice.color === currentBackground}
            aria-label={`배경 ${choice.name}`}
            title={choice.name}
            style={{ background: `var(--cell-${choice.color})` }}
            className={choice.color === currentBackground ? "table-menu-swatch active" : "table-menu-swatch"}
            onClick={run((e) => e.chain().setCellBackground(choice.color).run())}
          />
        ))}
        </div>
      </div>
      <div className="table-menu-divider" />
      <button type="button" role="menuitemcheckbox" aria-checked={headerRow} className="table-menu-item" onClick={run((e) => e.chain().toggleHeaderRow().run())}>
        머리글 행
        {headerRow && <Check size={14} aria-hidden />}
      </button>
      <div className="table-menu-divider" />
      {item("행 삭제", (e) => e.chain().deleteRow().run())}
      {item("열 삭제", (e) => e.chain().deleteColumn().run())}
      {item("표 삭제", (e) => e.chain().deleteTable().run(), { danger: true })}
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
