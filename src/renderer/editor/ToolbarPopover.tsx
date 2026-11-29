import { useEffect, useRef, useState, type ReactNode } from "react";

interface ToolbarPopoverProps {
  readonly label: string;
  readonly title: string;
  readonly face: ReactNode;
  readonly children: (close: () => void) => ReactNode;
  /** 내용 폭에 맞춘다. 아이콘 몇 개만 담는 선택판에 쓴다. */
  readonly compact?: boolean;
}

/** 툴바 버튼 + 아래로 펼치는 선택판. 편집기 선택 영역을 잃지 않도록 mousedown 을 막는다. */
export function ToolbarPopover({ label, title, face, children, compact = false }: ToolbarPopoverProps) {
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
        className="toolbar-button"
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
        <div className={compact ? "toolbar-panel compact" : "toolbar-panel"} onMouseDown={(event) => event.preventDefault()}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
