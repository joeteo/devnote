import { useEditorState, type Editor } from "@tiptap/react";
import { footnoteText } from "./footnote.js";
import { editorText } from "./messages/index.js";

/** 문서 끝 각주 목록. 저장 형식의 section[data-footnotes] 를 화면에 그린 것이다. 누르면 그 각주를 고친다. */
export function FootnoteList({ editor, onEdit }: { readonly editor: Editor; readonly onEdit: (pos: number) => void }) {
  const footnotes = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const found: { pos: number; text: string }[] = [];
      current.state.doc.descendants((node, pos) => {
        if (node.type.name === "footnote") found.push({ pos, text: footnoteText(node.attrs["content"] as string) });
      });
      return found;
    },
    equalityFn: (a, b) => b !== null && a.length === b.length && a.every((item, index) => item.pos === b[index]?.pos && item.text === b[index]?.text),
  });

  if (footnotes.length === 0) return null;
  const text = editorText();
  return (
    <section className="footnote-list" aria-label={text.footnote}>
      <ol>
        {footnotes.map((footnote) => (
          <li key={footnote.pos}>
            <button type="button" onClick={() => onEdit(footnote.pos)}>
              {footnote.text === "" ? <span className="footnote-empty">{text.emptyFootnote}</span> : footnote.text}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
