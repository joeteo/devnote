import { getMarkRange, type Editor } from "@tiptap/core";

/**
 * 링크를 건다. 링크 위에 있으면 그 링크를 바꾸고, 글을 골랐으면 그 글에 걸고,
 * 아무것도 고르지 않았으면 text 를 링크 글자로 넣는다. file 은 파일 링크의 data-file, button 은 버튼 모양(data-button 값, 글자 링크면 null).
 */
export function applyLink(editor: Editor, href: string, text: string, file: string | null, button: string | null): void {
  const attrs = { href, file, button } as { href: string };
  const chain = editor.chain().focus();
  if (editor.isActive("link")) {
    chain.extendMarkRange("link").setLink(attrs).run();
    return;
  }
  if (!editor.state.selection.empty) {
    chain.setLink(attrs).run();
    return;
  }
  chain.insertContent({ type: "text", text, marks: [{ type: "link", attrs }] }).run();
}

export function removeLink(editor: Editor): void {
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
}

/** 커서가 든 링크의 주소. 없으면 null. */
export function currentLinkHref(editor: Editor): string | null {
  const href = editor.getAttributes("link")["href"];
  return typeof href === "string" ? href : null;
}

/** 커서가 든 파일 링크의 data-file. 파일 링크가 아니면 null. */
export function currentLinkFile(editor: Editor): string | null {
  const file = editor.getAttributes("link")["file"];
  return typeof file === "string" ? file : null;
}

/** 커서가 든 링크의 버튼 모양. 버튼이 아니면 null. */
export function currentLinkButton(editor: Editor): string | null {
  const button = editor.getAttributes("link")["button"];
  return typeof button === "string" ? button : null;
}

/** pos 에 걸친 링크의 범위와 모양. 링크가 아니면 null */
export function linkAt(editor: Editor, pos: number): { readonly from: number; readonly to: number; readonly button: string | null } | null {
  const type = editor.schema.marks["link"];
  if (type === undefined) return null;
  const range = getMarkRange(editor.state.doc.resolve(pos), type);
  if (range === undefined) return null;
  const mark = editor.state.doc.nodeAt(range.from)?.marks.find((candidate) => candidate.type === type);
  return mark === undefined ? null : { from: range.from, to: range.to, button: mark.attrs["button"] as string | null };
}

/** 링크의 버튼 모양을 바꾼다. null 이면 글자 모양 */
export function setLinkButton(editor: Editor, pos: number, button: string | null): void {
  const range = linkAt(editor, pos);
  const mark = range === null ? undefined : editor.state.doc.nodeAt(range.from)?.marks.find((candidate) => candidate.type.name === "link");
  if (range === null || mark === undefined) return;
  editor.view.dispatch(editor.state.tr.addMark(range.from, range.to, mark.type.create({ ...mark.attrs, button })));
}
