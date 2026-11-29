import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CODE_LANGUAGES, codeLanguageName, PLAIN_TEXT } from "./code-languages.js";

/** 코드블록: 위 머리줄에 언어 선택과 복사. 본문은 ProseMirror 가 그대로 편집한다. */
export function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const language = (node.attrs["language"] as string | null) ?? PLAIN_TEXT;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = (): void => {
    void navigator.clipboard.writeText(node.textContent).then(() => setCopied(true));
  };

  return (
    <NodeViewWrapper className="code-block" data-lang={language}>
      <div className="code-block-header" contentEditable={false}>
        <div className="code-block-picker" ref={pickerRef}>
          <button
            type="button"
            className="code-block-language"
            aria-label="코드 언어"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {codeLanguageName(language)}
            <ChevronDown size={11} aria-hidden />
          </button>
          {open && (
            <div className="code-block-languages" role="listbox" aria-label="코드 언어 목록">
              {CODE_LANGUAGES.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  role="option"
                  aria-selected={candidate.id === language}
                  className={candidate.id === language ? "active" : undefined}
                  onClick={() => {
                    updateAttributes({ language: candidate.id });
                    setOpen(false);
                    editor.commands.focus();
                  }}
                >
                  {candidate.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="code-block-copy" aria-label="코드 복사" onClick={copy}>
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          {copied ? "복사됨" : "복사"}
        </button>
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
