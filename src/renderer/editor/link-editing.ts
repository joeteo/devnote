import type { Editor } from "@tiptap/core";

/**
 * 링크를 건다. 링크 위에 있으면 그 링크를 바꾸고, 글을 골랐으면 그 글에 걸고,
 * 아무것도 고르지 않았으면 text 를 링크 글자로 넣는다.
 */
export function applyLink(editor: Editor, href: string, text: string): void {
  const chain = editor.chain().focus();
  if (editor.isActive("link")) {
    chain.extendMarkRange("link").setLink({ href }).run();
    return;
  }
  if (!editor.state.selection.empty) {
    chain.setLink({ href }).run();
    return;
  }
  chain.insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).run();
}

export function removeLink(editor: Editor): void {
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
}

/** 커서가 든 링크의 주소. 없으면 null. */
export function currentLinkHref(editor: Editor): string | null {
  const href = editor.getAttributes("link")["href"];
  return typeof href === "string" ? href : null;
}
