import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { looksLikeMarkdown, markdownToEditorHtml } from "./markdown-import.js";
import { toMarkdown, type MarkdownResult } from "./markdown-export.js";
import { fileUrlOfLink } from "./file-link-status.js";

/** 붙여 넣은 HTML 이 문서 구조를 담았는가. VS Code 처럼 색만 입힌 div·span 이면 아니다. */
function htmlHasStructure(html: string): boolean {
  return /<(p|h[1-6]|ul|ol|li|table|pre|blockquote)[\s>]/i.test(html);
}

/** 모든 줄에 공통으로 붙은 앞 들여쓰기를 걷는다. 목록 일부를 복사하면 딸려 오는 들여쓰기다 */
export function withoutCommonIndent(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const indents = lines.filter((line) => line.trim() !== "").map((line) => /^[ \t]*/.exec(line)![0]);
  if (indents.length === 0) return text;
  let common = indents[0]!;
  for (const indent of indents) while (!indent.startsWith(common)) common = common.slice(0, -1);
  return common === "" ? text : lines.map((line) => (line.startsWith(common) ? line.slice(common.length) : line.trimStart())).join("\n");
}

/** VS Code 가 클립보드에 적은 언어. 없거나 읽지 못하면 null */
function vscodeLanguage(data: DataTransfer): string | null {
  try {
    const mode: unknown = JSON.parse(data.getData("vscode-editor-data")).mode;
    return typeof mode === "string" ? mode : null;
  } catch {
    return null;
  }
}

export interface MarkdownClipboardOptions {
  /** Ctrl+Shift+C. 변환 결과를 클립보드에 쓰고 손실을 알린다. 화면이 없는 편집기에서는 null. */
  readonly onCopy: ((result: MarkdownResult) => void) | null;
}

/**
 * 마크다운 붙여넣기와 마크다운으로 복사.
 * 글자로만 온 붙여넣기가 마크다운처럼 보이면 서식으로 바꾼다. 코드블록 안에서는 바꾸지 않는다.
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    markdownClipboard: {
      copyAsMarkdown: () => ReturnType;
    };
  }
}

export const MarkdownClipboard = Extension.create<MarkdownClipboardOptions>({
  name: "markdownClipboard",

  addOptions() {
    return { onCopy: null };
  },

  addCommands() {
    return {
      /** 고른 곳(없으면 노트 전체)을 마크다운으로 복사한다. Ctrl+Shift+C 와 명령 팔레트가 쓴다 */
      copyAsMarkdown:
        () =>
        ({ editor }) => {
          const onCopy = this.options.onCopy;
          if (onCopy === null) return false;
          const { selection, doc } = editor.state;
          onCopy(toMarkdown(selection.empty ? doc.content : selection.content().content, { fileUrl: fileUrlOfLink }));
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Shift-c": () => this.editor.commands.copyAsMarkdown() };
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
            // VS Code(Cursor·VSCodium)에서 복사한 코드는 코드블록 확장이 언어를 붙여 받는다. .md 파일에서 복사한 글은 마크다운이다
            if (data.types.includes("vscode-editor-data") && vscodeLanguage(data) !== "markdown") return false;
            const text = data.getData("text/plain");
            const html = data.getData("text/html");
            if (text === "" || (html !== "" && htmlHasStructure(html)) || !looksLikeMarkdown(text)) return false;
            // HTML 규칙대로 읽는다. 태그 사이·글 끝의 서식용 줄바꿈은 내용이 아니다
            editor.commands.insertContent(markdownToEditorHtml(withoutCommonIndent(text)), { parseOptions: { preserveWhitespace: false } });
            return true;
          },
        },
      }),
    ];
  },
});
