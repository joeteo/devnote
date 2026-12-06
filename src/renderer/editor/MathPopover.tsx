import type { Editor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

/** 수식 블록에서 Shift+Enter 가 넣는 것. LaTeX 는 입력의 줄바꿈을 띄어쓰기로 보므로 \\ 로 수식 줄도 바꾼다 */
const MATH_LINE_BREAK = " \\\\\n";
/** 입력칸이 이만큼 길어진 뒤에는 스크롤한다 */
const INPUT_MAX_LINES = 10;
import { renderMath } from "./math.js";
import { useAnchoredPopover } from "./anchored-popover.js";
import { editorText } from "./messages/index.js";

interface MathPopoverProps {
  readonly editor: Editor;
  /** 수식 노드의 위치 */
  readonly pos: number;
  readonly onClose: () => void;
}

/** 수식을 그 자리에서 고친다. 아래에 바로 그려 보인다. 비워 두고 닫으면 수식을 지운다. */
export function MathPopover({ editor, pos, onClose }: MathPopoverProps) {
  const node = editor.state.doc.nodeAt(pos);
  const block = node?.type.name === "mathBlock";
  const [latex, setLatex] = useState(() => (node?.attrs["latex"] as string | undefined) ?? "");
  const latexRef = useRef(latex);
  latexRef.current = latex;
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const anchorElement = (): HTMLElement | null => {
    const anchor = editor.view.nodeDOM(pos);
    return anchor instanceof HTMLElement ? anchor : null;
  };
  useLayoutEffect(() => {
    anchorElement()?.scrollIntoView({ block: "nearest" });
  }, []);
  const position = useAnchoredPopover(editor, () => anchorElement()?.getBoundingClientRect() ?? null, boxRef, 420, (rect, width) => ({
    left: block ? rect.left + (rect.width - width) / 2 : rect.left - 12,
    top: rect.bottom + 6,
  }));

  useEffect(() => {
    if (previewRef.current !== null) renderMath(previewRef.current, latex, block);
  }, [latex, block]);

  // 입력칸은 쓴 줄만큼 길어진다(INPUT_MAX_LINES 까지)
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input === null) return;
    const style = getComputedStyle(input);
    const lineHeight = Number.parseFloat(style.lineHeight);
    const chrome = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) + Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight + Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth), lineHeight * INPUT_MAX_LINES + chrome)}px`;
  }, [latex]);

  const finish = (): void => {
    onClose();
    editor.view.focus();
    const current = editor.state.doc.nodeAt(pos);
    if (current === null || !current.type.name.startsWith("math")) return;
    if (latexRef.current.trim() === "") editor.chain().deleteRange({ from: pos, to: pos + current.nodeSize }).run();
    else editor.chain().setTextSelection(pos + current.nodeSize).run();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!boxRef.current?.contains(event.target as Node)) finishRef.current();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  const change = (next: string): void => {
    setLatex(next);
    const current = editor.state.doc.nodeAt(pos);
    if (current === null || !current.type.name.startsWith("math")) return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, latex: next }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key !== "Enter") return;
    // Shift+Enter: 수식 블록은 수식 줄을 바꾸고, 문장 안 수식은 한 줄이라 줄을 바꾸지 않는다
    event.preventDefault();
    if (!block) return;
    const input = event.currentTarget;
    const { selectionStart, selectionEnd, value } = input;
    // 줄바꿈 앞뒤의 빈칸은 걷어 낸다. 글과 커서를 한 번에 바꿔, 바로 이어 친 글자도 새 줄에 들어간다
    const from = value.slice(0, selectionStart).trimEnd().length;
    const to = value.length - value.slice(selectionEnd).trimStart().length;
    input.setRangeText(MATH_LINE_BREAK, from, to, "end");
    change(input.value);
  };

  const text = editorText();
  return (
    <div ref={boxRef} className="math-popover" style={position} role="dialog" aria-label={text.equation}>
      <textarea
        ref={inputRef}
        autoFocus
        rows={1}
        spellCheck={false}
        className="math-popover-input"
        aria-label="LaTeX"
        placeholder={block ? "P_{avg} = \\frac{1}{T}\\int_0^T v(t)i(t)\\,dt" : "I = V/R"}
        value={latex}
        onChange={(event) => change(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div ref={previewRef} className="math-popover-preview" aria-hidden />
      <div className="math-popover-footer">
        <span className="math-popover-keys">
          <span>
            <kbd>Enter</kbd> {text.done}
          </span>
          {block && (
            <span>
              <kbd>Shift+Enter</kbd> {text.newLine}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            latexRef.current = "";
            finish();
          }}
        >
          {text.deleteEquation}
        </button>
      </div>
    </div>
  );
}
