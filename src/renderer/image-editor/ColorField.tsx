import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ColorPicker } from "./ColorPicker.js";

interface ColorFieldProps {
  readonly label: string;
  readonly value: string | null;
  readonly onPick: (color: string | null) => void;
  readonly recent: readonly string[];
  readonly allowNone?: boolean;
}

/** 보조 색(채우기·배경·테두리): 지금 색 칸을 누르면 색 목록이 펼쳐진다. 고르면 닫힌다 */
export function ColorField({ label, value, onPick, recent, allowNone = false }: ColorFieldProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div ref={rootRef} className="image-color-field">
      <button type="button" className="image-color-trigger" aria-label={label} aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span className={value === null ? "image-color-chip none" : "image-color-chip"} style={value === null ? undefined : { background: value }} />
        <span>{value === null ? "없음" : value}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <div className="image-color-popover">
          <ColorPicker
            label={label}
            value={value}
            recent={recent}
            allowNone={allowNone}
            onPick={(color) => {
              onPick(color);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
