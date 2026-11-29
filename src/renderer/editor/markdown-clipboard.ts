import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { looksLikeMarkdown, markdownToEditorHtml } from "./markdown-import.js";
import { toMarkdown, type MarkdownResult } from "./markdown-export.js";

/** 붙여 넣은 HTML 이 문서 구조를 담았는가. VS Code 처럼 색만 입힌 div·span 이면 아니다. */
function htmlHasStructure(html: string): boolean {
  return /<(p|h[1-6]|ul|ol|li|table|pre|blockquote)[\s>]/i.test(html);
}

export interface MarkdownClipboardOptions {
  /** Ctrl+Shift+C. 변환 결과를 클립보드에 쓰고 손실을 알린다. 화면이 없는 편집기에서는 null. */
  readonly onCopy: ((result: MarkdownResult) => void) | null;
}

/**
 * 마크다운 붙여넣기와 마크다운으로 복사.
 * 글자로만 온 붙여넣기가 마크다운처럼 보이면 서식으로 바꾼다. 코드블록 안에서는 바꾸지 않는다.
 */
export const MarkdownClipboard = Extension.create<MarkdownClipboardOptions>({
  name: "markdownClipboard",

  addOptions() {
    return { onCopy: null };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-c": () => {
        const onCopy = this.options.onCopy;
        const { selection, doc } = this.editor.state;
        if (onCopy === null) return false;
        const content = selection.empty ? doc.content : selection.content().content;
        onCopy(toMarkdown(content));
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey("markdownPaste"),
        props: {
          handlePaste: (view, event) => {
            const data = event.clipboardData;
            if (data === null) return false;
            if (view.state.selection.$from.parent.type.spec.code === true) return false;
            const text = data.getData("text/plain");
            const html = data.getData("text/html");
            if (text === "" || (html !== "" && htmlHasStructure(html)) || !looksLikeMarkdown(text)) return false;
            editor.commands.insertContent(markdownToEditorHtml(text));
            return true;
          },
        },
      }),
    ];
  },
});
