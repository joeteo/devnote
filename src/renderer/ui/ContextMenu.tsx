import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import "./context-menu.css";
import { shortcutHint } from "./shortcut-label.js";

/** 우클릭 메뉴(트리·노트 안 그림). 오른쪽에 단축키를 흐리게 보인다. */

/** 묶음 사이 구분선. 맨 앞·맨 뒤·겹친 것은 그리지 않는다 */
export const MENU_SEPARATOR = "separator";

export type ContextMenuEntry = ContextMenuItem | typeof MENU_SEPARATOR;

export interface ContextMenuItem {
  readonly label: string;
  readonly shortcut?: string;
  readonly run: () => void;
}

interface ContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly items: readonly ContextMenuEntry[];
  readonly onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  // 메뉴를 연 곳. 항목을 고르거나 Esc 로 닫으면 초점을 돌려준다(우클릭 [복사] 뒤 바로 Ctrl+V 가 되게).
  // 고른 항목이 다른 곳에 초점을 주면(이름 바꾸기 칸, 창) 그쪽이 나중이라 그대로 남는다
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const returnFocus = (): void => {
    if (opener.current?.isConnected === true) opener.current.focus({ preventScroll: true });
  };
  const [position, setPosition] = useState({ left: x, top: y });
  // 부르는 쪽이 렌더마다 새 함수를 넘겨도 메뉴를 다시 걸지 않는다. 다시 걸면 초점이 첫 항목으로 돌아간다
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // 창 밖으로 나가지 않게 당긴다
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (menu === null) return;
    const { width, height } = menu.getBoundingClientRect();
    setPosition({ left: Math.max(4, Math.min(x, window.innerWidth - width - 4)), top: Math.max(4, Math.min(y, window.innerHeight - height - 4)) });
  }, [x, y]);

  // 열 때 한 번만 첫 항목에 초점을 두고 닫기 조건을 건다
  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();

    const close = (): void => closeRef.current();
    const onPointerDown = (event: PointerEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("blur", close);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    if (event.key === "Escape") {
      returnFocus();
      onClose();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(current + step + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div ref={menuRef} className="context-menu" role="menu" style={position} onKeyDown={onKeyDown}>
      {tidySeparators(items).map((item, at) =>
        item === MENU_SEPARATOR ? (
          <div key={`separator-${at}`} role="separator" className="context-menu-separator" />
        ) : (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className="context-menu-item"
          onClick={() => {
            returnFocus();
            onClose();
            item.run();
          }}
        >
          <span>{item.label}</span>
          {item.shortcut !== undefined && <kbd>{shortcutHint(item.shortcut)}</kbd>}
        </button>
        ),
      )}
    </div>
  );
}

function tidySeparators(entries: readonly ContextMenuEntry[]): readonly ContextMenuEntry[] {
  const tidy: ContextMenuEntry[] = [];
  for (const entry of entries) {
    if (entry === MENU_SEPARATOR && (tidy.length === 0 || tidy[tidy.length - 1] === MENU_SEPARATOR)) continue;
    tidy.push(entry);
  }
  if (tidy[tidy.length - 1] === MENU_SEPARATOR) tidy.pop();
  return tidy;
}
