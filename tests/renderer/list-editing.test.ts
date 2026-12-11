// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { joinChildItemForward } from "../../src/renderer/editor/list-join.js";
import { editorToStoredHtml, storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function open(storedBody: string): Editor {
  editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(storedBody) });
  return editor;
}

/** 글 text 가 든 줄 끝에 커서를 둔다 */
function caretAtEndOf(target: Editor, text: string): void {
  let at = -1;
  target.state.doc.descendants((node, pos) => {
    if (at === -1 && node.isTextblock && node.textContent === text) at = pos + 1 + node.content.size;
  });
  if (at === -1) throw new Error(`줄을 찾지 못했다: ${text}`);
  target.view.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, at)));
}

function stored(target: Editor): string {
  return editorToStoredHtml(target.getHTML());
}

function deleteForward(target: Editor): boolean {
  return joinChildItemForward(target.state, (tr) => target.view.dispatch(tr));
}

describe("목록 항목 끝 Delete", () => {
  const nested = "<ul><li>{A}<ul><li>B<ul><li>C</li></ul></li><li>D</li></ul></li><li>E</li></ul>";

  it("빈 상위 항목: 하위 항목 글이 올라오고, 그 하위 항목은 한 단계 올라 형제 앞에 선다", () => {
    const target = open(nested.replace("{A}", ""));
    caretAtEndOf(target, "");
    expect(deleteForward(target)).toBe(true);
    expect(stored(target)).toBe("<ul><li>B<ul><li>C</li><li>D</li></ul></li><li>E</li></ul>");
    // 커서는 이은 자리(올라온 글 앞)
    expect(target.state.selection.$from.parent.textContent).toBe("B");
    expect(target.state.selection.$from.parentOffset).toBe(0);
  });

  it("글이 있는 상위 항목: 줄 끝에 하위 항목 글이 이어 붙는다", () => {
    const target = open(nested.replace("{A}", "A"));
    caretAtEndOf(target, "A");
    expect(deleteForward(target)).toBe(true);
    expect(stored(target)).toBe("<ul><li>AB<ul><li>C</li><li>D</li></ul></li><li>E</li></ul>");
  });

  it("하위 항목이 하나뿐이면 하위 목록이 사라진다", () => {
    const target = open("<ol><li>A<ol><li>B</li></ol></li><li>C</li></ol>");
    caretAtEndOf(target, "A");
    expect(deleteForward(target)).toBe(true);
    expect(stored(target)).toBe("<ol><li>AB</li><li>C</li></ol>");
  });

  it("할 일 목록도 같다. 상위 항목의 체크 상태를 지킨다", () => {
    const target = open('<ul><li data-checked="true">A<ul><li data-checked="false">B</li><li data-checked="false">D</li></ul></li></ul>');
    caretAtEndOf(target, "A");
    expect(deleteForward(target)).toBe(true);
    expect(stored(target)).toBe('<ul><li data-checked="true">AB<ul><li data-checked="false">D</li></ul></li></ul>');
  });

  it("바로 아래가 하위 항목이 아니면 목록 기본 처리에 맡긴다", () => {
    const target = open("<ul><li>A</li><li>B</li></ul>");
    caretAtEndOf(target, "A");
    expect(deleteForward(target)).toBe(false);
  });
});
