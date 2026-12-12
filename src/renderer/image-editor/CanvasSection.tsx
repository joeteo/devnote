import { useEffect, useState } from "react";
import { CANVAS_MAX } from "@shared/scene/index.js";
import { ColorPicker } from "./ColorPicker.js";
import { imageEditorText } from "./messages/index.js";

/** 캔버스 크기의 가장 작은 값(픽셀) */
const CANVAS_MIN = 16;

export interface CanvasSettings {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly onResize: (width: number, height: number) => void;
  readonly onFit: () => void;
  readonly onBackground: (color: string) => void;
}

/** 크기 칸 하나. Enter·칸 나가기로 적용하고, 맞지 않는 값은 되돌린다 */
function SizeInput({ label, value, onCommit }: { readonly label: string; readonly value: number; readonly onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (): void => {
    const next = Math.round(Number(draft));
    if (Number.isFinite(next) && next >= CANVAS_MIN && next <= CANVAS_MAX) {
      if (next !== value) onCommit(next);
    } else setDraft(String(value));
  };
  return (
    <label>
      <span>{label}</span>
      <input
        type="number"
        min={CANVAS_MIN}
        max={CANVAS_MAX}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
    </label>
  );
}

/** 캔버스 칸(설계서 5.7): 아무것도 고르지 않았을 때 패널에 보인다. 크기를 치고, 그린 것에 맞추고, 배경색을 고른다 */
export function CanvasSection({ canvas, recent }: { readonly canvas: CanvasSettings; readonly recent: readonly string[] }) {
  const text = imageEditorText();
  return (
    <>
      <section>
        <span className="image-panel-label">{text.canvasSize}</span>
        <div className="image-canvas-size">
          <SizeInput label={text.canvasWidth} value={canvas.width} onCommit={(width) => canvas.onResize(width, canvas.height)} />
          <span aria-hidden>×</span>
          <SizeInput label={text.canvasHeight} value={canvas.height} onCommit={(height) => canvas.onResize(canvas.width, height)} />
        </div>
        <button type="button" className="image-panel-link" onClick={canvas.onFit}>
          {text.fitToContent}
        </button>
      </section>
      <section>
        <span className="image-panel-label">{text.background}</span>
        <ColorPicker label={text.canvasBackground} value={canvas.background} recent={recent} onPick={(color) => color !== null && canvas.onBackground(color)} />
      </section>
    </>
  );
}
