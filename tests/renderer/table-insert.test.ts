// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { editorToStoredHtml, storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";
import { selectedCellSpan } from "../../src/renderer/editor/table.js";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** 3행 2열, 열 너비 30·70 */
const TABLE = [1, 2, 3].map((row) => `<tr><td data-width="30">${row}a</td><td data-width="70">${row}b</td></tr>`).join("");

function open(): Editor {
  editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(`<table><tbody>${TABLE}</tbody></table>`) });
  return editor;
}

/** 글이 text 인 칸 앞 위치 */
function cellBefore(target: Editor, text: string): number {
  let at = -1;
  target.state.doc.descendants((node, pos) => {
    if (at === -1 && node.type.spec["tableRole"] === "cell" && node.textContent === text) at = pos;
  });
  if (at === -1) throw new Error(`칸을 찾지 못했다: ${text}`);
  return at;
}

function selectCells(target: Editor, from: string, to: string): void {
  target.view.dispatch(target.state.tr.setSelection(CellSelection.create(target.state.doc, cellBefore(target, from), cellBefore(target, to))));
}

function rowTexts(target: Editor): string[] {
  return [...editorToStoredHtml(target.getHTML()).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...(row[1] ?? "").matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((cell) => cell[1] || "_").join(" "),
  );
}

describe("고른 수만큼 행·열 추가", () => {
  it("고른 행·열 수를 센다. 커서만 있으면 1×1", () => {
    const target = open();
    expect(selectedCellSpan(target.state)).toEqual({ rows: 1, columns: 1 });
    selectCells(target, "1a", "3b");
    expect(selectedCellSpan(target.state)).toEqual({ rows: 3, columns: 2 });
  });

  it("두 행을 고르고 위에 넣으면 두 행이 들어가고, 되돌리기 한 번에 모두 돌아간다", () => {
    const target = open();
    selectCells(target, "2a", "3b");
    target.commands.insertRows("above");
    expect(rowTexts(target)).toEqual(["1a 1b", "_ _", "_ _", "2a 2b", "3a 3b"]);
    target.commands.undo();
    expect(rowTexts(target)).toEqual(["1a 1b", "2a 2b", "3a 3b"]);
  });

  it("아래에 넣으면 고른 영역 바로 아래에 들어간다", () => {
    const target = open();
    selectCells(target, "1a", "2a");
    target.commands.insertRows("below");
    expect(rowTexts(target)).toEqual(["1a 1b", "2a 2b", "_ _", "_ _", "3a 3b"]);
  });

  it("커서만 있으면 하나만 넣는다", () => {
    const target = open();
    target.view.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, cellBefore(target, "2a") + 2)));
    target.commands.insertRows("below");
    expect(rowTexts(target)).toEqual(["1a 1b", "2a 2b", "_ _", "3a 3b"]);
  });

  it("두 열을 고르고 왼쪽에 넣으면 두 열이 들어가고 너비는 합 100 이다", () => {
    const target = open();
    selectCells(target, "1a", "1b");
    target.commands.insertColumns("left");
    expect(rowTexts(target)).toEqual(["_ _ 1a 1b", "_ _ 2a 2b", "_ _ 3a 3b"]);
    const widths = [...(/<tr>([\s\S]*?)<\/tr>/.exec(editorToStoredHtml(target.getHTML()))?.[1] ?? "").matchAll(/data-width="(\d+)"/g)].map((m) => Number(m[1]));
    expect(widths).toHaveLength(4);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeGreaterThanOrEqual(99);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(101);
  });

  it("합친 칸이 걸친 자리에 여러 행·열을 넣으면 합친 칸이 그만큼 늘어난다", () => {
    const merged = '<tr><td rowspan="2" colspan="2">m</td><td>1c</td></tr><tr><td>2c</td></tr><tr><td>3a</td><td>3b</td><td>3c</td></tr>';
    const target = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(`<table><tbody>${merged}</tbody></table>`) });
    editor = target;
    selectCells(target, "2c", "3c");
    target.commands.insertRows("above");
    expect(editorToStoredHtml(target.getHTML())).toMatch(/colspan="2" rowspan="4"|rowspan="4" colspan="2"/);
    selectCells(target, "3b", "3c");
    target.commands.insertColumns("left");
    expect(editorToStoredHtml(target.getHTML())).toMatch(/rowspan="4" colspan="4"|colspan="4" rowspan="4"/);
    expect(rowTexts(target).at(-1)).toBe("3a _ _ 3b 3c");
  });

  it("오른쪽에 넣으면 고른 영역 바로 오른쪽에 들어간다", () => {
    const target = open();
    selectCells(target, "1a", "3a");
    target.commands.insertColumns("right");
    expect(rowTexts(target)).toEqual(["1a _ 1b", "2a _ 2b", "3a _ 3b"]);
  });
});

describe("새 표", () => {
  it("머리글 행이 있는 3×3 을 넣고 머리글 칸만 가운데 정렬이다", () => {
    editor = new Editor({ extensions: editorExtensions(), content: "<p>앞</p>" });
    editor.chain().setTextSelection(3).insertNoteTable().run();
    const stored = editorToStoredHtml(editor.getHTML());
    expect([...stored.matchAll(/<th data-align="center">/g)]).toHaveLength(3);
    expect([...stored.matchAll(/<td>/g)]).toHaveLength(6);
  });
});

describe("열 너비 같게", () => {
  it("고른 열끼리 너비 합을 똑같이 나누고 다른 열은 그대로다", () => {
    const row = '<tr><td data-width="20">a</td><td data-width="31">b</td><td data-width="49">c</td></tr>';
    editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(`<table><tbody>${row}${row}</tbody></table>`) });
    selectCells(editor, "a", "b");
    expect(editor.commands.equalizeColumns()).toBe(true);
    const widths = [...editorToStoredHtml(editor.getHTML()).matchAll(/data-width="(\d+)"/g)].map((m) => Number(m[1]));
    expect(widths).toEqual([26, 25, 49, 26, 25, 49]);
  });

  it("한 열만 골랐으면 쓸 수 없다", () => {
    open();
    selectCells(editor!, "1a", "2a");
    expect(editor!.can().equalizeColumns()).toBe(false);
  });
});
