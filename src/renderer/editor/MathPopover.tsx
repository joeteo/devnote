import type { Editor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { renderMath } from "./math.js";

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
  const previewRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const anchor = editor.view.nodeDOM(pos);
    if (!(anchor instanceof HTMLElement)) return;
    anchor.scrollIntoView({ block: "nearest" });
    const rect = anchor.getBoundingClientRect();
    const width = boxRef.current?.getBoundingClientRect().width ?? 420;
    const left = block ? rect.left + (rect.width - width) / 2 : rect.left - 12;
    setPosition({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top: rect.bottom + 6 });
  }, [editor, pos, block]);

  useEffect(() => {
    if (previewRef.current !== null) renderMath(previewRef.current, latex, block);
  }, [latex, block]);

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
    if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing)) {
      event.preventDefault();
      finish();
    }
  };

  return (
    <div ref={boxRef} className="math-popover" style={position} role="dialog" aria-label="수식">
      <textarea
        autoFocus
        rows={block ? 3 : 1}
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
        <span>
          <kbd>↵</kbd> 완료 · <kbd>Shift+↵</kbd> 줄바꿈
        </span>
        <button
          type="button"
          onClick={() => {
            latexRef.current = "";
            finish();
          }}
        >
          수식 삭제
        </button>
      </div>
    </div>
  );
}
