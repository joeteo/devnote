import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import type { NodeType } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { DEFAULT_CODE_LANGUAGE, resolveCodeLanguage } from "@shared/render/code-languages.js";
import { detectCodeLanguage } from "@shared/render/code-language-detect.js";

/**
 * 코드 붙여넣기의 언어. VS Code 에서 복사한 글은 그 언어로 코드블록을 만들고,
 * 기본 언어의 빈 코드블록에 붙이면 VS Code 언어나 감지한 언어로 바꾼다.
 * 언어 바꾸기는 붙여넣기와 따로 되돌린다(Ctrl+Z 첫 번째는 언어만).
 */
export function codePasteLanguage(codeBlock: NodeType): Plugin {
  return new Plugin({
    key: new PluginKey("codePasteLanguage"),
    props: {
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (data === null) return false;
        const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
        if (text === "") return false;
        const vscodeLanguage = vscodeEditorLanguage(data);
        const { $from } = view.state.selection;
        if ($from.parent.type !== codeBlock) return vscodeLanguage === null ? false : insertCodeBlock(view, codeBlock, text, vscodeLanguage);
        if ($from.parent.content.size !== 0 || $from.parent.attrs["language"] !== DEFAULT_CODE_LANGUAGE) return false;
        const language = vscodeLanguage ?? detectCodeLanguage(text);
        if (language === null) return false;
        view.dispatch(view.state.tr.insertText(text).setMeta("paste", true));
        if (language !== DEFAULT_CODE_LANGUAGE) {
          const blockPosition = view.state.selection.$from.before();
          view.dispatch(closeHistory(view.state.tr.setNodeAttribute(blockPosition, "language", language)));
        }
        return true;
      },
    },
  });
}

/** VS Code(Cursor·VSCodium)가 클립보드에 넣는 언어. 없으면 null */
function vscodeEditorLanguage(data: DataTransfer): string | null {
  const raw = data.getData("vscode-editor-data");
  if (raw === "") return null;
  try {
    const mode = (JSON.parse(raw) as { mode?: unknown }).mode;
    return typeof mode === "string" && mode !== "" ? resolveCodeLanguage(mode) : null;
  } catch {
    return null;
  }
}

/** 코드블록 밖: 그 언어의 코드블록으로 바꿔 넣고 커서를 블록 안에 둔다 */
function insertCodeBlock(view: EditorView, codeBlock: NodeType, text: string, language: string): boolean {
  const tr = view.state.tr.replaceSelectionWith(codeBlock.create({ language }, view.state.schema.text(text)));
  if (tr.selection.$from.parent.type !== codeBlock) tr.setSelection(TextSelection.near(tr.doc.resolve(Math.max(0, tr.selection.from - 2))));
  view.dispatch(tr.setMeta("paste", true));
  return true;
}
