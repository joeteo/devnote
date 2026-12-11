import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface ToolbarPopoverProps {
  readonly label: string;
  readonly title: string;
  readonly face: ReactNode;
  readonly children: (close: () => void) => ReactNode;
  /** 내용 폭에 맞춘다. 아이콘 몇 개만 담는 선택판에 쓴다. */
  readonly compact?: boolean;
  /** 버튼 모양. 기본은 툴바 아이콘 버튼 */
  readonly buttonClassName?: string;
  /** 선택판을 버튼 오른쪽 끝에 맞춘다. 툴바 끝의 넓은 선택판이 화면 밖으로 나가지 않게 */
  readonly alignEnd?: boolean;
  /** 밖에서 여닫을 때(우클릭 메뉴로 여는 선택판) */
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly disabled?: boolean;
}

/** 툴바 버튼 + 아래로 펼치는 선택판. 편집기 선택 영역을 잃지 않도록 mousedown 을 막는다. */
export function ToolbarPopover({ label, title, face, children, compact = false, buttonClassName = "toolbar-button", alignEnd = false, open: openProp, onOpenChange, disabled = false }: ToolbarPopoverProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const openRef = useRef(onOpenChange);
  openRef.current = onOpenChange;
  const setOpen = useCallback((value: boolean): void => {
    if (openRef.current === undefined) setOwnOpen(value);
    else openRef.current(value);
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  return (
    <div ref={rootRef} className="toolbar-popover">
      <button
        type="button"
        className={buttonClassName}
        aria-label={label}
        title={title}
        aria-expanded={open}
        aria-haspopup="true"
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {face}
      </button>
      {open && (
        <div className={["toolbar-panel", compact ? "compact" : "", alignEnd ? "end" : ""].filter((name) => name !== "").join(" ")} onMouseDown={(event) => {
            // 입력 칸은 눌러 초점을 받는다. 나머지는 편집기 선택 영역을 지킨다
            if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
          }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
