import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Check, Copy } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { ContextMenu } from "../ui/ContextMenu.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { CODE_LANGUAGES, PLAIN_TEXT, codeLanguageName } from "@shared/render/code-languages.js";
import { focusEditorNow } from "./focus-now.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { editorText } from "./messages/index.js";

const LANGUAGE_OPTIONS: readonly SelectOption<string>[] = CODE_LANGUAGES.map((language) => ({ value: language.id, label: codeLanguageName(language.id) }));

/** 코드블록: 위 머리줄에 언어 선택(Ctrl+Alt+L)과 복사. 본문은 ProseMirror 가 그대로 편집한다. */
export function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const text = editorText();
  const language = (node.attrs["language"] as string | null) ?? PLAIN_TEXT;
  const lineCount = node.attrs["lineNumbers"] === true ? node.textContent.split("\n").length : 0;
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = (): void => {
    void navigator.clipboard.writeText(node.textContent).then(() => setCopied(true));
  };

  // 목록에 없는 이름(저장된 파일의 zig 같은)도 그대로 보인다
  const options = LANGUAGE_OPTIONS.some((option) => option.value === language) ? LANGUAGE_OPTIONS : [...LANGUAGE_OPTIONS, { value: language, label: language }];

  return (
    <NodeViewWrapper
      className="code-block"
      data-lang={language}
      // React 로 그린 블록의 이벤트는 본문(NoteEditor)의 우클릭 처리까지 올라가지 않아 여기서 받는다
      onContextMenu={(event: MouseEvent<HTMLElement>) => {
        if (!editor.isEditable || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <div className="code-block-header" contentEditable={false}>
        <SelectMenu
          label={text.codeLanguage}
          title={`${text.changeLanguage} (${shortcutLabel("Ctrl+Alt+L")})`}
          value={language}
          options={options}
          searchable
          triggerClassName="code-block-language"
          menuWidth={180}
          onChange={(next) => updateAttributes({ language: next })}
          onDone={() => focusEditorNow(editor)}
        />
        <button type="button" className="code-block-copy" aria-label={text.copyCode} onClick={copy}>
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          {copied ? text.copied : text.copy}
        </button>
      </div>
      <pre data-line-numbers={lineCount > 0 ? "" : undefined}>
        {lineCount > 0 && (
          <span className="code-line-numbers" contentEditable={false} aria-hidden>
            {Array.from({ length: lineCount }, (_, index) => index + 1).join("\n")}
          </span>
        )}
        <NodeViewContent<"code"> as="code" />
      </pre>
      {menu !== null &&
        createPortal(
          <ContextMenu
            x={menu.x}
            y={menu.y}
            items={[{ label: lineCount > 0 ? text.hideLineNumbers : text.showLineNumbers, run: () => updateAttributes({ lineNumbers: lineCount === 0 }) }]}
            onClose={() => setMenu(null)}
          />,
          document.body,
        )}
    </NodeViewWrapper>
  );
}
