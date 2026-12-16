import type { Editor } from "@tiptap/core";
import { useState } from "react";
import { BUTTON_COLORS, BUTTON_SHAPES, buttonLookOf, buttonValueOf, type ButtonLook } from "@shared/render/link-button.js";
import { linkAt, setLinkButton } from "./link-editing.js";
import { editorText } from "./messages/index.js";

/** 버튼 모양 링크를 우클릭하면 메뉴 위에 보이는 모양·색 고르기. 고르면 바로 바뀌고 메뉴는 열려 있다 */
export function ButtonLookPicker({ editor, pos, value }: { readonly editor: Editor; readonly pos: number; readonly value: string }) {
  const text = editorText();
  const [look, setLook] = useState(() => buttonLookOf(value));
  const pick = (next: ButtonLook): void => {
    if (linkAt(editor, pos) === null) return;
    setLook(next);
    setLinkButton(editor, pos, buttonValueOf(next));
  };
  return (
    <div className="button-look-picker">
      <div role="radiogroup" aria-label={text.buttonShape}>
        {BUTTON_SHAPES.map((shape) => (
          <button key={shape} type="button" role="radio" aria-checked={look.shape === shape} className="button-look-shape" onClick={() => pick({ ...look, shape })}>
            {text.buttonShapeName(shape)}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label={text.buttonColor}>
        {BUTTON_COLORS.map((color) => (
          <button key={color} type="button" role="radio" aria-checked={look.color === color} className="button-look-color" aria-label={text.buttonColorName(color)} title={text.buttonColorName(color)} onClick={() => pick({ ...look, color })}>
            <span style={{ background: `var(--button-solid-${color})` }} />
          </button>
        ))}
      </div>
    </div>
  );
}
