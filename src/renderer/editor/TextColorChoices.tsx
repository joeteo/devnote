import type { Editor } from "@tiptap/core";
import { ChevronDown } from "lucide-react";
import { HIGHLIGHT_CHOICES, TEXT_COLORS } from "./text-format.js";
import { editorText } from "./messages/index.js";

/** 형광 단추 얼굴: 지금 형광색(없으면 빈 칸) */
export function HighlightFace({ current }: { readonly current: string | null }) {
  return (
    <span className="toolbar-select">
      {current === null ? <span className="highlight-face none" /> : <span className="highlight-face" style={{ background: `var(--mark-${current})` }}>A</span>}
      <ChevronDown size={11} aria-hidden />
    </span>
  );
}

/** 글자색 단추 얼굴: 지금 글자색 */
export function TextColorFace({ current }: { readonly current: string | null }) {
  return (
    <span className="toolbar-select">
      <span className="text-color-face" style={current === null ? undefined : { color: current }}>A</span>
      <ChevronDown size={11} aria-hidden />
    </span>
  );
}

/** 형광 없음 + 형광색. 고르면 적용하고 onDone */
export function HighlightGrid({ editor, current, onDone }: { readonly editor: Editor; readonly current: string | null; readonly onDone: () => void }) {
  const text = editorText();
  const pick = (color: string | null): void => {
    if (color === null) editor.chain().focus().unsetHighlight().run();
    else editor.chain().focus().setHighlight({ color }).run();
    onDone();
  };
  return (
    <div className="color-grid">
      <button type="button" className={current === null ? "swatch-button active" : "swatch-button"} aria-label={text.noHighlight} title={text.none} onClick={() => pick(null)}>
        <span className="color-chip none" />
      </button>
      {HIGHLIGHT_CHOICES.map((color) => (
        <button
          key={color}
          type="button"
          className={color === current ? "swatch-button active" : "swatch-button"}
          aria-label={text.highlightNamed(text.colorName(color))}
          title={text.colorName(color)}
          onClick={() => pick(color)}
        >
          <span className="color-chip" style={{ background: `var(--mark-${color})` }}>A</span>
        </button>
      ))}
    </div>
  );
}

/** 기본색 + 글자색. 고르면 적용하고 onDone */
export function TextColorGrid({ editor, current, onDone }: { readonly editor: Editor; readonly current: string | null; readonly onDone: () => void }) {
  const text = editorText();
  const pick = (value: string | null): void => {
    editor.chain().focus().setTextColor(value).run();
    onDone();
  };
  return (
    <div className="color-grid">
      <button type="button" className={current === null ? "swatch-button active" : "swatch-button"} aria-label={text.defaultColor} title={text.defaultColor} onClick={() => pick(null)}>
        <span className="color-chip default">A</span>
      </button>
      {TEXT_COLORS.map((choice) => (
        <button
          key={choice.value}
          type="button"
          className={choice.value === current ? "swatch-button active" : "swatch-button"}
          aria-label={text.colorName(choice.color)}
          title={text.colorName(choice.color)}
          onClick={() => pick(choice.value)}
        >
          <span className="color-chip" style={{ color: choice.value }}>A</span>
        </button>
      ))}
    </div>
  );
}
