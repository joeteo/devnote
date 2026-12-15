// @vitest-environment jsdom
import { createDocument, Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";
import { diffNotes, type DiffKind, type DiffMark, type NoteDiff } from "../../src/renderer/history/note-diff.js";
import { withSceneKeys } from "../../src/renderer/history/version-scenes.js";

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

/** 그 종류·단위로 칠한 범위의 글. 블록이면 블록 이름을 앞에 붙인다 */
function painted(result: NoteDiff, kind: DiffKind, scope: DiffMark["scope"]): string[] {
  return result.marks
    .filter((mark) => mark.kind === kind && mark.scope === scope)
    .map((mark) => {
      const text = result.doc.textBetween(mark.from, mark.to, "|", "#");
      return scope === "block" ? result.doc.nodeAt(mark.from)?.type.name + ":" + text : text;
    });
}

function hiddenText(result: NoteDiff): string[] {
  return result.hidden.map((range) => result.doc.textBetween(range.from, range.to, "|"));
}

const IMAGE = (id: string, caption: string): string =>
  '<figure data-img="' + id + '"><img src="../../assets/' + id + '/composite.png" width="820" height="460"><figcaption>' + caption + "</figcaption></figure>";
const paragraphs = (texts: readonly string[]): string => texts.map((text) => "<p>" + text + "</p>").join("");

describe("버전 비교", () => {
  it("이미지 편집만 바뀌면 옛 그림과 새 그림을 둔다. 장면이 남지 않은 버전과는 같은 것으로 본다", () => {
    const ID = "img_0123456789ab";
    const body = "<p>글</p>" + IMAGE(ID, "보드");
    const none = new Map<string, string>();
    const before = new Map([[ID, "옛 장면"]]);
    const after = new Map([[ID, "새 장면"]]);
    const compare = (older: ReadonlyMap<string, string>, newer: ReadonlyMap<string, string>): NoteDiff => diffNotes(withSceneKeys(docOf(body), older, newer), withSceneKeys(docOf(body), newer, older));
    const changed = compare(before, after);
    expect(painted(changed, "deleted", "block")).toEqual(["figure:보드"]);
    expect(painted(changed, "inserted", "block")).toEqual(["figure:보드"]);
    expect(changed.marks.map((mark) => changed.doc.nodeAt(mark.from)?.attrs["sceneKey"])).toEqual(["옛 장면", "새 장면"]);
    expect(compare(after, after).marks).toEqual([]);
    expect(compare(none, after).marks).toEqual([]);
  });

  it("같은 문서는 칠할 곳도 숨길 곳도 없다", () => {
    const body = paragraphs(["하나", "둘", "셋", "넷"]);
    const result = diff(body, body);
    expect(result.marks).toEqual([]);
    expect(result.hidden).toEqual([]);
    expect(result.gaps).toEqual([]);
    expect(result.doc.textContent).toBe("하나둘셋넷");
  });

  it("문단을 더하고 지우면 그 줄을 칠하고, 지운 줄도 제자리에 남는다", () => {
    const result = diff(paragraphs(["하나", "지울 문단", "셋"]), paragraphs(["하나", "셋", "새 문단"]));
    expect(painted(result, "deleted", "block")).toEqual(["paragraph:지울 문단"]);
    expect(painted(result, "inserted", "block")).toEqual(["paragraph:새 문단"]);
    expect(result.doc.textBetween(0, result.doc.content.size, "|")).toBe("하나|지울 문단|셋|새 문단");
  });

  it("단어를 바꾸면 옛 줄과 새 줄을 위아래로 두고 줄 안에서 바뀐 단어를 칠한다", () => {
    const result = diff("<p>클럭은 8 MHz 로 둔다</p>", "<p>클럭은 16 MHz 로 둔다</p>");
    expect(painted(result, "deleted", "block")).toEqual(["paragraph:클럭은 8 MHz 로 둔다"]);
    expect(painted(result, "inserted", "block")).toEqual(["paragraph:클럭은 16 MHz 로 둔다"]);
    expect(painted(result, "deleted", "word")).toEqual(["8"]);
    expect(painted(result, "inserted", "word")).toEqual(["16"]);
  });

  it("겹치는 단어가 절반 미만이면 줄 안은 칠하지 않는다", () => {
    const result = diff("<p>첫 번째 초안 문장</p>", "<p>완전히 다른 새 글이 됐다</p>");
    expect(painted(result, "deleted", "block")).toEqual(["paragraph:첫 번째 초안 문장"]);
    expect(painted(result, "inserted", "block")).toEqual(["paragraph:완전히 다른 새 글이 됐다"]);
    expect(result.marks.filter((mark) => mark.scope === "word")).toEqual([]);
  });

  it("바뀐 단어 사이 빈칸은 한 덩어리로 칠한다", () => {
    const result = diff("<p>하나 둘 셋 넷</p>", "<p>하나 둘 다섯 여섯</p>");
    expect(painted(result, "deleted", "word")).toEqual(["셋 넷"]);
    expect(painted(result, "inserted", "word")).toEqual(["다섯 여섯"]);
  });

  it("목록 항목을 더하면 그 항목을 칠한다", () => {
    const result = diff("<ol><li>하나</li><li>둘</li></ol>", "<ol><li>하나</li><li>둘</li><li>셋</li></ol>");
    expect(painted(result, "inserted", "block")).toEqual(["listItem:셋"]);
  });

  it("표는 행 단위로 비교한다", () => {
    const table = (rows: string): string => "<table><tbody><tr><td>이름</td><td>값</td></tr>" + rows + "</tbody></table>";
    const result = diff(table("<tr><td>baud</td><td>9600</td></tr>"), table("<tr><td>baud</td><td>115200</td></tr><tr><td>parity</td><td>none</td></tr>"));
    expect(painted(result, "deleted", "block")).toEqual(["tableRow:baud|9600"]);
    expect(painted(result, "inserted", "block")).toEqual(["tableRow:baud|115200", "tableRow:parity|none"]);
  });

  it("코드 블록은 줄 단위로 비교하고 짝지은 줄 안에서 바뀐 글을 칠한다", () => {
    const result = diff('<pre><code data-lang="c">int a = 1;\nint b = 2;\nreturn a;</code></pre>', '<pre><code data-lang="c">int a = 1;\nint b = 3;\nreturn a;</code></pre>');
    expect(result.doc.textContent).toBe("int a = 1;\nint b = 2;\nint b = 3;\nreturn a;");
    expect(painted(result, "deleted", "line")).toEqual(["int b = 2;"]);
    expect(painted(result, "inserted", "line")).toEqual(["int b = 3;"]);
    expect(painted(result, "deleted", "word")).toEqual(["2"]);
    expect(painted(result, "inserted", "word")).toEqual(["3"]);
  });

  it("코드 블록 마지막 줄을 바꿔도 줄이 붙지 않는다", () => {
    const result = diff('<pre><code data-lang="c">a\nb</code></pre>', '<pre><code data-lang="c">a\nc</code></pre>');
    expect(result.doc.textContent).toBe("a\nb\nc");
    expect(painted(result, "deleted", "line")).toEqual(["b"]);
    expect(painted(result, "inserted", "line")).toEqual(["c"]);
  });

  it("그림을 바꾸면 옛 그림과 새 그림을 위아래로 둔다", () => {
    const result = diff(IMAGE("img_aaaaaaaaaaaa", "보드"), IMAGE("img_bbbbbbbbbbbb", "보드"));
    expect(result.marks.map((mark) => [mark.kind, result.doc.nodeAt(mark.from)?.attrs["imageId"]])).toEqual([
      ["deleted", "img_aaaaaaaaaaaa"],
      ["inserted", "img_bbbbbbbbbbbb"],
    ]);
  });

  it("그림 캡션만 바꾸면 옛 그림과 새 그림을 두고 캡션에서 바뀐 단어를 칠한다", () => {
    const result = diff(IMAGE("img_aaaaaaaaaaaa", "보드 앞면"), IMAGE("img_aaaaaaaaaaaa", "보드 뒷면"));
    expect(painted(result, "deleted", "word")).toEqual(["앞면"]);
    expect(painted(result, "inserted", "word")).toEqual(["뒷면"]);
  });

  it("글은 같고 서식만 바뀌어도 옛 줄과 새 줄을 둔다", () => {
    const result = diff(paragraphs(["주의 사항", "그대로"]), "<p><strong>주의</strong> 사항</p><p>그대로</p>");
    expect(painted(result, "deleted", "block")).toEqual(["paragraph:주의 사항"]);
    expect(painted(result, "inserted", "block")).toEqual(["paragraph:주의 사항"]);
    expect(result.marks.filter((mark) => mark.scope === "word")).toEqual([]);
  });

  it("제목 단계만 바뀌어도 옛 줄과 새 줄을 둔다", () => {
    const result = diff("<h2>설치</h2>", "<h3>설치</h3>");
    expect(painted(result, "deleted", "block")).toEqual(["heading:설치"]);
    expect(painted(result, "inserted", "block")).toEqual(["heading:설치"]);
  });

  it("바뀐 줄 앞뒤 한 줄만 남기고 나머지를 숨긴다", () => {
    const texts = (changed: string): string[] => ["1", "2", "3", "4", changed, "6", "7", "8", "9"].map((text) => "문단 " + text);
    const result = diff(paragraphs(texts("5")), paragraphs(texts("다섯")));
    expect(hiddenText(result)).toEqual(["문단 1", "문단 2", "문단 3", "문단 7", "문단 8", "문단 9"]);
    expect(result.gaps).toEqual([
      { pos: result.hidden[0]!.from },
      { pos: result.hidden[3]!.from },
    ]);
  });

  it("한 줄만 남는 구간은 숨기지 않는다", () => {
    const result = diff(paragraphs(["가", "나", "다"]), paragraphs(["가", "나 더", "다"]));
    expect(result.hidden).toEqual([]);
    expect(result.gaps).toEqual([]);
  });

  it("목록 항목이 바뀌면 옛 항목과 새 항목을 따로 두어 번호가 줄마다 붙는다", () => {
    const list = (third: string): string => "<ol><li>하나</li><li>" + third + "</li><li>셋</li></ol>";
    const result = diff(list("BRR 0x1D4C"), list("BRR 0x271"));
    const items: string[] = [];
    result.doc.firstChild!.forEach((item) => items.push(item.textContent));
    expect(items).toEqual(["하나", "BRR 0x1D4C", "BRR 0x271", "셋"]);
    expect(painted(result, "deleted", "block")).toEqual(["listItem:BRR 0x1D4C"]);
    expect(painted(result, "inserted", "block")).toEqual(["listItem:BRR 0x271"]);
    expect(painted(result, "deleted", "word")).toEqual(["0x1D4C"]);
    expect(painted(result, "inserted", "word")).toEqual(["0x271"]);
  });

  it("바뀌지 않은 코드 블록은 바뀐 곳 바로 옆이어도 하나만으로도 숨긴다", () => {
    const code = '<pre><code data-lang="c">int a;\nint b;</code></pre>';
    const result = diff(code + paragraphs(["바꿀 줄"]), code + paragraphs(["바꾼 줄"]));
    expect(hiddenText(result)).toEqual(["int a;\nint b;"]);
    expect(result.gaps).toEqual([{ pos: 0 }]);
  });

  it("목록 항목이 모두 숨으면 목록째 숨긴다", () => {
    const list = "<ul><li>하나</li><li>둘</li><li>셋</li></ul>";
    const result = diff(list + paragraphs(["앞", "바꿀 줄"]), list + paragraphs(["앞", "바꾼 줄"]));
    expect(result.hidden.map((range) => result.doc.nodeAt(range.from)?.type.name)).toEqual(["bulletList"]);
  });

  it("바뀐 코드 블록과 목록은 통째로 보이고 구분선을 그 안에 두지 않는다", () => {
    const code = (changed: string): string => '<pre><code data-lang="c">' + ["L1", "L2", "L3", "L4", "L5", "L6", changed, "L8", "L9", "L10", "L11", "L12"].join("\n") + "</code></pre>";
    const list = (changed: string): string => "<ul>" + ["하나", "둘", changed, "넷", "다섯"].map((item) => "<li>" + item + "</li>").join("") + "</ul>";
    const result = diff(code("L7") + list("셋"), code("L7 바꿈") + list("셋 바꿈"));
    expect(result.hidden).toEqual([]);
    expect(result.gaps).toEqual([]);
  });
});
