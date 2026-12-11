import { useEffect, useRef, useState } from "react";
import { CANVAS_MAX } from "@shared/scene/index.js";
import { imageEditorText } from "./messages/index.js";

/** 캔버스 크기의 가장 작은 값(픽셀) */
const CANVAS_MIN = 16;

/** 크기 글자("1600 × 900")에서 두 수를 읽는다 */
function sizeOf(label: string): readonly [number, number] {
  const [width = 0, height = 0] = label.split("×").map((part) => Number(part.trim()));
  return [width, height];
}

/** 캔버스 크기 메뉴(설계서 5.7). 가로·세로를 넣고 Enter 로 적용하거나, 그린 것에 맞춘다 */
export function CanvasSizeMenu({ size, onApply, onFit, onClose }: { readonly size: string; readonly onApply: (width: number, height: number) => void; readonly onFit: () => void; readonly onClose: () => void }) {
  const text = imageEditorText();
  const [initialWidth, initialHeight] = sizeOf(size);
  const [width, setWidth] = useState(String(initialWidth));
  const [height, setHeight] = useState(String(initialHeight));
  const menuRef = useRef<HTMLFormElement>(null);

  // 결과 크기가 바뀌면(내용에 맞추기, 되돌리기) 칸도 따라간다
  useEffect(() => {
    const [nextWidth, nextHeight] = sizeOf(size);
    setWidth(String(nextWidth));
    setHeight(String(nextHeight));
  }, [size]);

  useEffect(() => {
    menuRef.current?.querySelector("input")?.select();
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && menuRef.current?.parentElement?.contains(event.target) !== true) onClose();
    };
    window.addEventListener("pointerdown", closeOutside, true);
    return () => window.removeEventListener("pointerdown", closeOutside, true);
  }, [onClose]);

  const valid = (value: string): number | null => {
    const number = Math.round(Number(value));
    return Number.isFinite(number) && number >= CANVAS_MIN && number <= CANVAS_MAX ? number : null;
  };
  const nextWidth = valid(width);
  const nextHeight = valid(height);

  return (
    <form
      ref={menuRef}
      className="image-size-menu"
      aria-label={text.canvasSize}
      onKeyDown={(event) => {
        // 편집기 단축키(도구 글자·Esc 닫기)로 넘기지 않는다
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (nextWidth === null || nextHeight === null) return;
        onApply(nextWidth, nextHeight);
        onClose();
      }}
    >
      <label>
        <span>{text.canvasWidth}</span>
        <input type="number" min={CANVAS_MIN} max={CANVAS_MAX} value={width} aria-invalid={nextWidth === null} onChange={(event) => setWidth(event.target.value)} />
      </label>
      <span className="image-size-menu-times" aria-hidden>
        ×
      </span>
      <label>
        <span>{text.canvasHeight}</span>
        <input type="number" min={CANVAS_MIN} max={CANVAS_MAX} value={height} aria-invalid={nextHeight === null} onChange={(event) => setHeight(event.target.value)} />
      </label>
      <div className="image-size-menu-actions">
        <button type="button" onClick={onFit}>
          {text.fitToContent}
        </button>
        <button type="submit" className="primary" disabled={nextWidth === null || nextHeight === null}>
          {text.apply}
        </button>
      </div>
    </form>
  );
}
