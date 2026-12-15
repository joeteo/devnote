import type { Editor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { footnoteText } from "./footnote.js";
import { useAnchoredPopover } from "./anchored-popover.js";
import { useGrowingInput } from "./growing-input.js";
import { editorText } from "./messages/index.js";

interface FootnotePopoverProps {
  readonly editor: Editor;
  /** 각주 참조의 위치 */
  readonly pos: number;
  readonly onClose: () => void;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 각주를 그 자리에서 쓴다. Enter 나 바깥 클릭으로 닫고, 비워 두고 닫으면 각주를 지운다. */
export function FootnotePopover({ editor, pos, onClose }: FootnotePopoverProps) {
  const node = editor.state.doc.nodeAt(pos);
  const [text, setText] = useState(() => footnoteText((node?.attrs["content"] as string | undefined) ?? ""));
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef(text);
  textRef.current = text;

  const anchorElement = (): HTMLElement | null => {
    const anchor = editor.view.nodeDOM(pos);
    return anchor instanceof HTMLElement ? anchor : null;
  };
  useLayoutEffect(() => {
    anchorElement()?.scrollIntoView({ block: "nearest" });
  }, []);
  const position = useAnchoredPopover(editor, () => anchorElement()?.getBoundingClientRect() ?? null, boxRef, 360, (rect) => ({
    left: rect.left - 12,
    top: rect.bottom + 6,
  }));

  useGrowingInput(inputRef, text);

  const finish = (): void => {
    onClose();
    // 닫자마자 이어 치는 글자가 편집기로 가도록 바로 포커스를 돌린다
    editor.view.focus();
    const current = editor.state.doc.nodeAt(pos);
    if (current?.type.name !== "footnote") return;
    const chain = editor.chain();
    if (textRef.current.trim() === "") chain.deleteRange({ from: pos, to: pos + current.nodeSize }).run();
    else chain.setTextSelection(pos + current.nodeSize).run();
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
    setText(next);
    const current = editor.state.doc.nodeAt(pos);
    if (current?.type.name !== "footnote") return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, content: escapeHtml(next) }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing)) {
      event.preventDefault();
      finish();
    }
  };

  const messages = editorText();
  return (
    <div ref={boxRef} className="footnote-popover" style={position} role="dialog" aria-label={messages.footnote}>
      <textarea
        ref={inputRef}
        autoFocus
        rows={1}
        className="footnote-popover-input"
        aria-label={messages.footnoteText}
        placeholder={messages.footnotePlaceholder}
        value={text}
        onChange={(event) => change(event.target.value.replace(/\n/g, " "))}
        onKeyDown={onKeyDown}
      />
      <div className="footnote-popover-footer">
        <span>
          <kbd>↵</kbd> {messages.done}
        </span>
        <button
          type="button"
          onClick={() => {
            textRef.current = "";
            finish();
          }}
        >
          {messages.deleteFootnote}
        </button>
      </div>
    </div>
  );
}
