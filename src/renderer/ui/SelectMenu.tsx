import { Check, ChevronDown } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./select-menu.css";

export interface SelectOption<T> {
  readonly value: T;
  readonly label: string;
  /** 목록에서 이 항목을 그릴 글꼴. 글꼴 고르기에 쓴다. */
  readonly fontFamily?: string;
}

/** 단추 아래(모자라면 위)에 목록을 띄운다. 창 맨 위 층이라 설정 창에 잘리지 않는다. */
function useFloating(open: boolean, anchor: HTMLElement | null, menu: HTMLElement | null, menuWidth: number | undefined): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    if (!open) setStyle({ visibility: "hidden" });
    if (!open || anchor === null || menu === null) return;
    const rect = anchor.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = window.innerHeight - rect.bottom - 8 >= height;
    const minWidth = Math.max(rect.width, menuWidth ?? 0);
    const width = Math.max(minWidth, menu.offsetWidth);
    // 단추 왼쪽 끝에 맞추고, 창 오른쪽을 넘으면 안으로 당긴다
    setStyle({ top: below ? rect.bottom + 4 : rect.top - height - 4, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), minWidth });
  }, [open, anchor, menu, menuWidth]);
  return style;
}

/**
 * 고르기 목록. VS Code 메뉴처럼 4px 모서리·옅은 그림자, 왼쪽 체크 칸.
 * searchable 이면 위에 찾기 칸을 둔다(글꼴·코드 언어처럼 긴 목록). 위아래 화살표로 옮기고 Enter 로 고른다.
 * 설정 창과 코드블록 언어가 함께 쓴다.
 */
export function SelectMenu<T>({
  label,
  value,
  options,
  onChange,
  searchable = false,
  width,
  menuWidth,
  face,
  triggerClassName,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly searchable?: boolean;
  readonly width?: number;
  /** 목록의 가장 좁은 폭. 없으면 단추 폭. 작은 단추(코드블록 머리줄)에서 목록을 넓힐 때 쓴다. */
  readonly menuWidth?: number;
  /** 단추 모양. 쓰는 곳마다 다르다(설정 창 상자, 코드블록 머리줄 글자). */
  readonly triggerClassName: string;
  /** 단추에 보일 모양. 없으면 고른 항목의 이름. */
  readonly face?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);
  const style = useFloating(open, buttonRef.current, menu, menuWidth);
  const selected = options.find((option) => option.value === value);
  const needle = query.trim().toLowerCase();
  const shown = needle === "" ? options : options.filter((option) => option.label.toLowerCase().includes(needle));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      // 설정 창까지 닫히지 않게 목록만 닫는다
      event.stopImmediatePropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  // 자리를 잡아 보이게 된 뒤에 초점을 준다. 숨은 동안에는 초점이 들어가지 않는다
  const placed = open && style.visibility !== "hidden";
  useEffect(() => {
    if (!placed) return;
    menuRef.current?.querySelector<HTMLElement>(searchable ? "input" : '[aria-selected="true"]')?.focus();
    menuRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [placed, searchable]);

  const pick = (option: SelectOption<T>): void => {
    onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{ width, fontFamily: selected?.fontFamily }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{face ?? selected?.label}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={(element) => {
              menuRef.current = element;
              setMenu(element);
            }}
            className="select-menu"
            style={style}
          >
            {searchable && (
              <input
                className="select-menu-search"
                type="search"
                aria-label={`${label} 찾기`}
                placeholder="찾기"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    menuRef.current?.querySelector<HTMLElement>('[role="option"]')?.focus();
                    return;
                  }
                  const first = shown[0];
                  if (event.key !== "Enter" || first === undefined) return;
                  // 막지 않으면 초점이 단추로 옮겨 간 뒤 같은 Enter 가 단추를 눌러 목록이 다시 열린다
                  event.preventDefault();
                  pick(first);
                }}
              />
            )}
            <div
              className="select-menu-list"
              role="listbox"
              aria-label={label}
              onKeyDown={(event) => {
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                event.preventDefault();
                const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
                const index = items.indexOf(document.activeElement as HTMLElement);
                items[Math.max(0, Math.min(items.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
              }}
            >
              {shown.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  style={{ fontFamily: option.fontFamily }}
                  onClick={() => pick(option)}
                >
                  <span className="select-menu-check">{option.value === value && <Check size={12} aria-hidden />}</span>
                  {option.label}
                </button>
              ))}
              {shown.length === 0 && <p className="select-menu-empty">맞는 항목이 없습니다.</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
