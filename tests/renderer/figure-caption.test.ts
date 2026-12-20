// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { captionTextOnly } from "../../src/renderer/editor/figure-caption.js";
import { storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

const IMAGE = '<figure data-img="img_0123456789ab"><img src="x.png"><figcaption>기능 체크 화면</figcaption></figure>';
const DIAGRAM = '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart LR\n  A --> B</code></pre><figcaption>흐름</figcaption></figure>';

function open(html: string): Editor {
  editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(`<p>앞</p>${html}<p>뒤</p>`) });
  return editor;
}

/** 이름이 name 인 첫 블록의 위치 */
function nodePos(target: Editor, name: string): number {
  let at = -1;
  target.state.doc.descendants((node, pos) => {
    if (at === -1 && node.type.name === name) at = pos;
  });
  if (at === -1) throw new Error(`블록을 찾지 못했다: ${name}`);
  return at;
}

function selectCaption(target: Editor, name: string, from: number, to: number): void {
  const pos = nodePos(target, name);
  target.view.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, pos + 1 + from, pos + 1 + to)));
}

describe("캡션 글 복사", () => {
  it("이미지 캡션 안에서 고른 글은 글만 남는다", () => {
    const target = open(IMAGE);
    selectCaption(target, "figure", 0, 8);
    const slice = captionTextOnly(target.state.selection.content());
    expect(slice.openStart).toBe(0);
    expect(slice.openEnd).toBe(0);
    expect(slice.content.childCount).toBe(1);
    expect(slice.content.firstChild?.isText).toBe(true);
    expect(slice.content.textBetween(0, slice.content.size)).toBe("기능 체크 화면");
  });

  it("다이어그램 캡션 일부도 글만 남는다", () => {
    const target = open(DIAGRAM);
    selectCaption(target, "diagram", 0, 1);
    const slice = captionTextOnly(target.state.selection.content());
    expect(slice.content.firstChild?.isText).toBe(true);
    expect(slice.content.textBetween(0, slice.content.size)).toBe("흐");
  });

  it("그림 블록을 통째로 고르거나 캡션 밖까지 고르면 그대로다", () => {
    const target = open(IMAGE);
    const pos = nodePos(target, "figure");
    target.view.dispatch(target.state.tr.setSelection(NodeSelection.create(target.state.doc, pos)));
    const whole = target.state.selection.content();
    expect(captionTextOnly(whole)).toBe(whole);

    target.view.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, pos + 2, target.state.doc.content.size - 1)));
    const across = target.state.selection.content();
    expect(captionTextOnly(across)).toBe(across);
  });
});
