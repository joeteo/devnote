import type { Editor } from "@tiptap/react";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LIST_START_MAX } from "./list-start.js";
import { editorText } from "./messages/index.js";

interface NumberingPanelProps {
  readonly editor: Editor;
  readonly start: number;
  /** 앞 번호 목록에 이어 매길 때의 시작 번호. 앞 목록이 없으면 null */
  readonly continued: number | null;
  readonly close: () => void;
}

/** 툴바 번호 매기기 선택판: 위에 "이어 매기기", 아래에 시작 번호 칸 */
export function NumberingPanel({ editor, start, continued, close }: NumberingPanelProps) {
  const text = editorText();
  const [value, setValue] = useState(String(start));
  const inputRef = useRef<HTMLInputElement>(null);
  const number = Number(value);
  const valid = Number.isInteger(number) && number >= 1 && number <= LIST_START_MAX;

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const apply = (): void => {
    if (!valid) return;
    close();
    editor.chain().focus().setListStart(number).run();
  };

  return (
    <div className="numbering-panel">
      <button
        type="button"
        className="numbering-continue"
        disabled={continued === null}
        onClick={() => {
          close();
          editor.chain().focus().continuePreviousList().run();
        }}
      >
        <span>{text.continueNumberingShort}</span>
        {continued !== null && <span className="numbering-hint">{text.continueNumberingFrom(continued)}</span>}
      </button>
      <div className="numbering-separator" role="separator" />
      <div className="numbering-start">
        <label htmlFor="numbering-start-input">{text.listStartNumber}</label>
        <input
          id="numbering-start-input"
          ref={inputRef}
          type="number"
          min={1}
          max={LIST_START_MAX}
          value={value}
          aria-invalid={!valid}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            apply();
          }}
        />
        <button type="button" className="numbering-apply" aria-label={text.applyListStart} title={text.applyListStart} disabled={!valid} onClick={apply}>
          <Check size={13} aria-hidden />
        </button>
      </div>
    </div>
  );
}
