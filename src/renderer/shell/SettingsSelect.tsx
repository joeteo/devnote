import { Check, ChevronDown } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface SelectOption<T> {
  readonly value: T;
  readonly label: string;
  /** 목록에서 이 항목을 그릴 글꼴. 글꼴 고르기에 쓴다. */
  readonly fontFamily?: string;
}

/** 단추 아래(모자라면 위)에 목록을 띄운다. 창 맨 위 층이라 설정 창에 잘리지 않는다. */
function useFloating(open: boolean, anchor: HTMLElement | null, menu: HTMLElement | null): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    if (!open || anchor === null || menu === null) return;
    const rect = anchor.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = window.innerHeight - rect.bottom - 8 >= height;
    const width = Math.max(rect.width, menu.offsetWidth);
    setStyle({ top: below ? rect.bottom + 4 : rect.top - height - 4, left: Math.min(rect.right - width, window.innerWidth - width - 8), minWidth: rect.width });
  }, [open, anchor, menu]);
  return style;
}

/**
 * 설정 창의 드롭다운. VS Code 메뉴처럼 4px 모서리·옅은 그림자, 왼쪽 체크 칸.
 * searchable 이면 위에 찾기 칸을 둔다(글꼴처럼 긴 목록).
 */
export function SettingsSelect<T>({
  label,
  value,
  options,
  onChange,
  searchable = false,
  width = 180,
  face,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly searchable?: boolean;
  readonly width?: number;
  /** 단추에 보일 모양. 없으면 고른 항목의 이름. */
  readonly face?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);
  const style = useFloating(open, buttonRef.current, menu);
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
    if (!open) return;
    setQuery("");
    menuRef.current?.querySelector<HTMLElement>(searchable ? "input" : '[aria-selected="true"]')?.focus();
    menuRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, searchable]);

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
        className="settings-select"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{ width, fontFamily: selected?.fontFamily }}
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
            className="settings-menu"
            style={style}
          >
            {searchable && (
              <input
                className="settings-menu-search"
                type="search"
                aria-label={`${label} 찾기`}
                placeholder="찾기"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  const first = shown[0];
                  if (event.key !== "Enter" || first === undefined) return;
                  // 막지 않으면 초점이 단추로 옮겨 간 뒤 같은 Enter 가 단추를 눌러 목록이 다시 열린다
                  event.preventDefault();
                  pick(first);
                }}
              />
            )}
            <div className="settings-menu-list" role="listbox" aria-label={label}>
              {shown.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  style={{ fontFamily: option.fontFamily }}
                  onClick={() => pick(option)}
                >
                  <span className="settings-menu-check">{option.value === value && <Check size={12} aria-hidden />}</span>
                  {option.label}
                </button>
              ))}
              {shown.length === 0 && <p className="settings-menu-empty">맞는 항목이 없습니다.</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
