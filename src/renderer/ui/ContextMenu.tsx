import { ChevronRight } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import "./context-menu.css";
import { shortcutHint } from "./shortcut-label.js";

/** 우클릭 메뉴(트리·노트 안 그림). 오른쪽에 단축키를 흐리게 보인다. 항목은 하위 메뉴를 가질 수 있다 */

/** 묶음 사이 구분선. 맨 앞·맨 뒤·겹친 것은 그리지 않는다 */
export const MENU_SEPARATOR = "separator";

export type ContextMenuEntry = ContextMenuItem | typeof MENU_SEPARATOR;

export type ContextMenuItem =
  | { readonly label: string; readonly shortcut?: string; readonly run: () => void; readonly disabled?: boolean }
  | { readonly label: string; readonly submenu: readonly ContextMenuEntry[]; readonly disabled?: boolean };

interface ContextMenuProps {
  readonly x: number;
  readonly y: number;
  /** 항목 위에 두는 칸. 여기서 고른 것은 메뉴를 닫지 않는다 */
  readonly header?: ReactNode;
  readonly items: readonly ContextMenuEntry[];
  readonly onClose: () => void;
}

/** 창 가장자리와 띄울 틈 */
const EDGE = 4;
/** 하위 메뉴 항목에서 다른 항목으로 옮겨 갈 때 하위 메뉴를 닫기 전 기다리는 시간. 하위 메뉴로 비스듬히 가는 길에 다른 항목을 지나도 닫히지 않게 한다 */
const SUBMENU_CLOSE_DELAY_MS = 250;

type Place = (size: { readonly width: number; readonly height: number }) => { readonly left: number; readonly top: number };

export function ContextMenu({ x, y, header, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  // 메뉴를 연 곳. 항목을 고르거나 Esc 로 닫으면 초점을 돌려준다(우클릭 [복사] 뒤 바로 Ctrl+V 가 되게).
  // 고른 항목이 다른 곳에 초점을 주면(이름 바꾸기 칸, 창) 그쪽이 나중이라 그대로 남는다
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const returnFocus = (): void => {
    if (opener.current?.isConnected === true) opener.current.focus({ preventScroll: true });
  };
  // 부르는 쪽이 렌더마다 새 함수를 넘겨도 메뉴를 다시 걸지 않는다. 다시 걸면 초점이 첫 항목으로 돌아간다
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // 열 때 한 번만 닫기 조건을 건다. 하위 메뉴도 메뉴 요소 안에 그려 밖 누르기 판정에 함께 든다
  useEffect(() => {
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

  const place: Place = (size) => ({
    left: Math.max(EDGE, Math.min(x, window.innerWidth - size.width - EDGE)),
    top: Math.max(EDGE, Math.min(y, window.innerHeight - size.height - EDGE)),
  });

  return (
    <MenuList
      listRef={menuRef}
      header={header}
      items={items}
      place={place}
      focusFirst
      onRun={(run) => {
        returnFocus();
        onClose();
        run();
      }}
      onDismiss={() => {
        returnFocus();
        onClose();
      }}
    />
  );
}

interface MenuListProps {
  readonly listRef?: RefObject<HTMLDivElement | null>;
  readonly header?: ReactNode;
  readonly items: readonly ContextMenuEntry[];
  readonly place: Place;
  /** 열리면 첫 항목에 초점을 둔다(우클릭, 키보드로 연 하위 메뉴). 마우스를 올려 연 하위 메뉴는 두지 않는다 */
  readonly focusFirst: boolean;
  readonly onRun: (run: () => void) => void;
  /** Esc: 메뉴를 모두 닫는다 */
  readonly onDismiss: () => void;
  /** ←: 하위 메뉴만 닫고 부모 항목으로 돌아간다 */
  readonly onBack?: () => void;
}

/** 메뉴 한 단. 방향키는 이 단의 항목 사이만 옮긴다 */
function MenuList({ listRef, header, items, place, focusFirst, onRun, onDismiss, onBack }: MenuListProps) {
  const ownRef = useRef<HTMLDivElement>(null);
  const ref = listRef ?? ownRef;
  // 크기를 재기 전에도 자리를 잡아 둔다(숨겨 두면 첫 항목이 초점을 받지 못한다). 그린 뒤 크기로 다시 당긴다
  const [position, setPosition] = useState(() => place({ width: 0, height: 0 }));
  /** 열린 하위 메뉴: 항목 자리와 키보드로 열었는가 */
  const [open, setOpen] = useState<{ readonly at: number; readonly byKeyboard: boolean } | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  /** ← 로 하위 메뉴를 닫으면 그 부모 항목. 하위 메뉴가 사라진 뒤에 초점을 돌려준다(사라지는 중에 주면 놓친다) */
  const returnTo = useRef<number | null>(null);
  const entries = tidySeparators(items);

  // 창 밖으로 나가지 않게 당긴다
  useLayoutEffect(() => {
    const menu = ref.current;
    if (menu === null) return;
    const { width, height } = menu.getBoundingClientRect();
    setPosition(place({ width, height }));
    // 자리는 처음 그릴 때 한 번 정한다
  }, []);

  useEffect(() => {
    if (focusFirst) buttonsOf(ref.current)[0]?.focus();
    return () => window.clearTimeout(closeTimer.current);
    // 열 때 한 번만
  }, []);

  const cancelClose = (): void => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
  };
  const closeSoon = (): void => {
    if (open === null || closeTimer.current !== undefined) return;
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = undefined;
      setOpen(null);
    }, SUBMENU_CLOSE_DELAY_MS);
  };

  useEffect(() => {
    if (open !== null || returnTo.current === null) return;
    ref.current?.querySelector<HTMLButtonElement>(`:scope > button[data-at="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [open, ref]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onDismiss();
      return;
    }
    if (event.key === "ArrowLeft" && onBack !== undefined) {
      event.preventDefault();
      onBack();
      return;
    }
    const buttons = buttonsOf(ref.current);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowRight") {
      const at = Number(buttons[current]?.dataset.at);
      const entry = entries[at];
      if (entry !== undefined && entry !== MENU_SEPARATOR && "submenu" in entry) {
        event.preventDefault();
        cancelClose();
        setOpen({ at, byKeyboard: true });
      }
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(current + step + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      style={position}
      onKeyDown={onKeyDown}
    >
      {header}
      {entries.map((entry, at) => {
        if (entry === MENU_SEPARATOR) return <div key={`separator-${at}`} role="separator" className="context-menu-separator" />;
        if ("submenu" in entry) {
          const expanded = open?.at === at;
          const button = (
            <button
              key={entry.label}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={expanded}
              data-at={at}
              disabled={entry.disabled === true}
              className={expanded ? "context-menu-item open" : "context-menu-item"}
              onPointerEnter={() => {
                cancelClose();
                setOpen({ at, byKeyboard: false });
              }}
              onClick={() => {
                cancelClose();
                setOpen({ at, byKeyboard: true });
              }}
            >
              <span>{entry.label}</span>
              <ChevronRight size={14} aria-hidden className="context-menu-arrow" />
            </button>
          );
          return !expanded ? button : (
            <Fragment key={entry.label}>
              {button}
              <SubMenu
                  parent={ref}
                  at={at}
                  items={entry.submenu}
                  focusFirst={open.byKeyboard}
                  onRun={onRun}
                  onDismiss={onDismiss}
                  onBack={() => {
                    returnTo.current = at;
                    setOpen(null);
                  }}
                  onEnter={cancelClose}
                />
            </Fragment>
          );
        }
        return (
          <button
            key={entry.label}
            type="button"
            role="menuitem"
            data-at={at}
            className="context-menu-item"
            disabled={entry.disabled === true}
            onPointerEnter={closeSoon}
            onClick={() => onRun(entry.run)}
          >
            <span>{entry.label}</span>
            {entry.shortcut !== undefined && <kbd>{shortcutHint(entry.shortcut)}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

interface SubMenuProps {
  readonly parent: RefObject<HTMLDivElement | null>;
  readonly at: number;
  readonly items: readonly ContextMenuEntry[];
  readonly focusFirst: boolean;
  readonly onRun: (run: () => void) => void;
  readonly onDismiss: () => void;
  readonly onBack: () => void;
  readonly onEnter: () => void;
}

/** 부모 항목 오른쪽에 붙여 연다. 창 밖으로 나가면 왼쪽으로 뒤집는다 */
function SubMenu({ parent, at, items, focusFirst, onRun, onDismiss, onBack, onEnter }: SubMenuProps) {
  const place: Place = (size) => {
    const item = parent.current?.querySelector<HTMLElement>(`:scope > button[data-at="${at}"]`)?.getBoundingClientRect();
    if (item === undefined) return { left: EDGE, top: EDGE };
    const right = item.right + 2;
    const left = right + size.width + EDGE <= window.innerWidth ? right : Math.max(EDGE, item.left - size.width - 2);
    // 첫 항목이 부모 항목과 같은 높이에 오게 메뉴 안쪽 여백만큼 올린다
    const top = Math.max(EDGE, Math.min(item.top - 5, window.innerHeight - size.height - EDGE));
    return { left, top };
  };
  return (
    // 메뉴 단 안에서 자리를 차지하지 않는다(안의 메뉴는 화면에 고정해 띄운다)
    <div className="context-submenu" onPointerEnter={onEnter}>
      <MenuList items={items} place={place} focusFirst={focusFirst} onRun={onRun} onDismiss={onDismiss} onBack={onBack} />
    </div>
  );
}

function buttonsOf(menu: HTMLDivElement | null): HTMLButtonElement[] {
  return Array.from(menu?.querySelectorAll<HTMLButtonElement>(":scope > button:not(:disabled)") ?? []);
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
