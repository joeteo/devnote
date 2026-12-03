import { useEffect, useRef, useState, type ReactNode } from "react";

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
}

/** 툴바 버튼 + 아래로 펼치는 선택판. 편집기 선택 영역을 잃지 않도록 mousedown 을 막는다. */
export function ToolbarPopover({ label, title, face, children, compact = false, buttonClassName = "toolbar-button", alignEnd = false }: ToolbarPopoverProps) {
  const [open, setOpen] = useState(false);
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
  }, [open]);

  return (
    <div ref={rootRef} className="toolbar-popover">
      <button
        type="button"
        className={buttonClassName}
        aria-label={label}
        title={title}
        aria-expanded={open}
        aria-haspopup="true"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
      >
        {face}
      </button>
      {open && (
        <div className={["toolbar-panel", compact ? "compact" : "", alignEnd ? "end" : ""].filter((name) => name !== "").join(" ")} onMouseDown={(event) => event.preventDefault()}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
