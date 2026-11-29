import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { SceneRect } from "@shared/scene/index.js";
import { TEXT_FONT_FAMILY } from "./render-scene.js";
import type { TextEdit } from "./SceneCanvas.js";

/** 반투명 배경을 CSS 로. 캔버스 그리기와 같은 색이 나온다. */
function backgroundCss(color: string | null, opacity: number): string {
  if (color === null) return "transparent";
  return opacity >= 1 ? color : `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)`;
}

/**
 * 캔버스 위에서 글자를 쓰는 칸. 그려질 글자와 같은 자리·글꼴·크기로 겹쳐 놓아, 확정해도 글자가 움직이지 않는다.
 * Enter 로 확정, Shift+Enter 로 줄 바꿈, Esc 로 취소. 바깥을 누르면 확정한다.
 */
export function TextInput({
  edit,
  area,
  viewScale,
  onCommit,
  onCancel,
}: {
  readonly edit: TextEdit;
  readonly area: SceneRect;
  readonly viewScale: number;
  readonly onCommit: (text: string) => void;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(edit.shape.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);
  const shape = edit.shape;
  const size = shape.size * viewScale;
  const padding = shape.background === null ? 0 : size * 0.4;

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (commit: boolean): void => {
    if (finished.current) return;
    finished.current = true;
    if (commit) onCommit(value);
    else onCancel();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      finish(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finish(false);
    }
    event.stopPropagation();
  };

  return (
    <textarea
      ref={ref}
      className="image-text-input"
      aria-label="글자"
      rows={1}
      value={value}
      placeholder="글자 입력"
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => finish(true)}
      style={{
        left: (shape.x - area.x) * viewScale - padding,
        top: (shape.y - area.y) * viewScale - padding,
        padding,
        font: `600 ${size}px/1.3 ${TEXT_FONT_FAMILY}`,
        color: shape.color,
        background: backgroundCss(shape.background, shape.backgroundOpacity ?? 1),
        borderRadius: shape.size * 0.3 * viewScale,
      }}
    />
  );
}
