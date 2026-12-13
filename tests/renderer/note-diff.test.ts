// @vitest-environment jsdom
import { createDocument, Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";
import { diffNotes, diffText, type DiffKind, type NoteDiff } from "../../src/renderer/history/note-diff.js";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

/** 미리보기처럼 두 버전을 한 편집기 스키마로 읽는다 */
function docOf(body: string): PmNode {
  if (editors.length === 0) editors.push(new Editor({ extensions: editorExtensions() }));
  return createDocument(storedToEditorHtml(body), editors[0]!.schema);
}

function diff(older: string, newer: string): NoteDiff {
  return diffNotes(docOf(older), docOf(newer));
}

/** 그 종류로 칠한 범위의 글. 블록이면 블록 이름을 앞에 붙인다 */
function painted(result: NoteDiff, kind: DiffKind): string[] {
  return result.marks
    .filter((mark) => mark.kind === kind)
    .map((mark) => {
      const text = result.doc.textBetween(mark.from, mark.to, "|", "#");
      return mark.block ? `${result.doc.nodeAt(mark.from)?.type.name}:${text}` : text;
    });
}

const IMAGE = (id: string, caption: string): string =>
  `<figure data-img="${id}"><img src="../../assets/${id}/composite.png" width="820" height="460"><figcaption>${caption}</figcaption></figure>`;

describe("버전 비교", () => {
  it("같은 문서는 칠할 곳도 접을 곳도 없다", () => {
    const body = "<p>하나</p><p>둘</p><p>셋</p><p>넷</p>";
    const result = diff(body, body);
    expect(result.marks).toEqual([]);
    expect(result.folds).toEqual([]);
    expect(result.doc.textContent).toBe("하나둘셋넷");
  });

  it("문단을 더하고 지우면 블록 전체를 칠하고, 지운 문단도 제자리에 남는다", () => {
    const result = diff("<p>하나</p><p>지울 문단</p><p>셋</p>", "<p>하나</p><p>셋</p><p>새 문단</p>");
    expect(painted(result, "deleted")).toEqual(["paragraph:지울 문단"]);
    expect(painted(result, "inserted")).toEqual(["paragraph:새 문단"]);
    expect(result.doc.textBetween(0, result.doc.content.size, "|")).toBe("하나|지울 문단|셋|새 문단");
  });

  it("단어를 바꾸면 그 단어만 칠한다", () => {
    const result = diff("<p>클럭은 8 MHz 로 둔다</p>", "<p>클럭은 16 MHz 로 둔다</p>");
    expect(painted(result, "deleted")).toEqual(["8"]);
    expect(painted(result, "inserted")).toEqual(["16"]);
    expect(result.doc.textContent).toBe("클럭은 816 MHz 로 둔다");
  });

  it("겹치는 단어가 절반 미만이면 문단을 통째로 지우고 더한다", () => {
    const result = diff("<p>첫 번째 초안 문장</p>", "<p>완전히 다른 새 글이 됐다</p>");
    expect(painted(result, "deleted")).toEqual(["paragraph:첫 번째 초안 문장"]);
    expect(painted(result, "inserted")).toEqual(["paragraph:완전히 다른 새 글이 됐다"]);
  });

  it("겹치는 단어가 절반이면 단어 단위로 칠한다", () => {
    const result = diff("<p>하나 둘 셋 넷</p>", "<p>하나 둘 다섯 여섯</p>");
    expect(painted(result, "deleted")).toEqual(["셋 넷"]);
    expect(painted(result, "inserted")).toEqual(["다섯 여섯"]);
  });

  it("목록 항목 하나를 고치면 그 항목 안만 칠한다", () => {
    const result = diff("<ul><li>전원</li><li>클럭 설정</li><li>GPIO</li></ul>", "<ul><li>전원</li><li>클럭 설정 확인</li><li>GPIO</li></ul>");
    expect(painted(result, "inserted")).toEqual([" 확인"]);
    expect(painted(result, "deleted")).toEqual([]);
    expect(result.doc.childCount).toBe(1);
  });

  it("목록 항목을 더하면 그 항목 전체를 칠한다", () => {
    const result = diff("<ol><li>하나</li><li>둘</li></ol>", "<ol><li>하나</li><li>둘</li><li>셋</li></ol>");
    expect(painted(result, "inserted")).toEqual(["listItem:셋"]);
  });

  it("표는 행 단위로 비교한다", () => {
    const table = (rows: string): string => `<table><tbody><tr><td>이름</td><td>값</td></tr>${rows}</tbody></table>`;
    const result = diff(table("<tr><td>baud</td><td>9600</td></tr>"), table("<tr><td>baud</td><td>115200</td></tr><tr><td>parity</td><td>none</td></tr>"));
    expect(painted(result, "deleted")).toEqual(["tableRow:baud|9600"]);
    expect(painted(result, "inserted")).toEqual(["tableRow:baud|115200", "tableRow:parity|none"]);
  });

  it("코드 블록은 줄 단위로 비교한다", () => {
    const result = diff('<pre><code data-lang="c">int a = 1;\nint b = 2;\nreturn a;</code></pre>', '<pre><code data-lang="c">int a = 1;\nint b = 3;\nreturn a;</code></pre>');
    expect(painted(result, "deleted")).toEqual(["int b = 2;\n"]);
    expect(painted(result, "inserted")).toEqual(["int b = 3;\n"]);
    expect(result.doc.textContent).toBe("int a = 1;\nint b = 2;\nint b = 3;\nreturn a;");
  });

  it("코드 블록 마지막 줄을 바꿔도 줄이 붙지 않는다", () => {
    const result = diff('<pre><code data-lang="c">a\nb</code></pre>', '<pre><code data-lang="c">a\nc</code></pre>');
    expect(result.doc.textContent).toBe("a\nb\nc");
    expect(painted(result, "deleted")).toEqual(["b\n"]);
    expect(painted(result, "inserted")).toEqual(["c"]);
  });

  it("그림을 바꾸면 이전과 이후를 위아래로 둔다", () => {
    const result = diff(IMAGE("img_aaaaaaaaaaaa", "보드"), IMAGE("img_bbbbbbbbbbbb", "보드"));
    expect(result.marks.map((mark) => [mark.kind, result.doc.nodeAt(mark.from)?.attrs["imageId"]])).toEqual([
      ["deleted", "img_aaaaaaaaaaaa"],
      ["inserted", "img_bbbbbbbbbbbb"],
    ]);
  });

  it("그림 캡션만 바꾸면 캡션의 단어를 칠한다", () => {
    const result = diff(IMAGE("img_aaaaaaaaaaaa", "보드 앞면"), IMAGE("img_aaaaaaaaaaaa", "보드 뒷면"));
    expect(painted(result, "deleted")).toEqual(["앞면"]);
    expect(painted(result, "inserted")).toEqual(["뒷면"]);
  });

  it("글은 같고 서식만 바뀌면 변경 표시만 한다", () => {
    const result = diff("<p>주의 사항</p><p>그대로</p>", "<p><strong>주의</strong> 사항</p><p>그대로</p>");
    expect(painted(result, "changed")).toEqual(["paragraph:주의 사항"]);
    expect(painted(result, "inserted")).toEqual([]);
    expect(painted(result, "deleted")).toEqual([]);
  });

  it("제목 단계만 바뀌어도 변경 표시만 한다", () => {
    const result = diff("<h2>설치</h2>", "<h3>설치</h3>");
    expect(painted(result, "changed")).toEqual(["heading:설치"]);
  });

  it("바뀐 곳과 앞뒤 한 블록만 두고 나머지를 접는다", () => {
    const paragraphs = (changed: string): string => ["1", "2", "3", "4", changed, "6", "7", "8", "9"].map((text) => `<p>문단 ${text}</p>`).join("");
    const result = diff(paragraphs("5"), paragraphs("다섯"));
    // 지운 단어가 같은 문단에 남아 블록 수는 그대로다
    expect(result.doc.childCount).toBe(9);
    expect(result.folds).toEqual([
      { start: 0, end: 3 },
      { start: 6, end: 9 },
    ]);
  });

  it("한 블록만 남는 구간은 접지 않는다", () => {
    const result = diff("<p>가</p><p>나</p><p>다</p>", "<p>가</p><p>나 더</p><p>다</p>");
    expect(result.folds).toEqual([]);
  });
});

describe("제목 비교", () => {
  it("단어 단위로 나눈다", () => {
    expect(diffText("UART 초기화", "UART DMA 초기화")).toEqual([
      { text: "UART ", kind: "same" },
      { text: "DMA ", kind: "inserted" },
      { text: "초기화", kind: "same" },
    ]);
  });
});
