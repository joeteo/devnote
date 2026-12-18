import { describe, expect, it } from "vitest";
import type { SceneElement } from "../../src/shared/scene/index.js";
import { markViews, nextCounterValue, resolveTarget } from "../../src/shared/scene/mark-views.js";
import { colorOf, MarkProblems, readCrop, readMark, readMarks, readPatch } from "../../src/shared/scene/marks.js";

describe("AI 표시 형식 읽기", () => {
  it("색 이름·짧은 hex 를 #rrggbb 로 바꾸고, 형광펜은 형광 이름을 먼저 본다", () => {
    expect(colorOf("Blue")).toBe("#1c7ed6");
    expect(colorOf("light-red")).toBe("#ffc9c9");
    expect(colorOf("#ABC")).toBe("#aabbcc");
    expect(colorOf("orange", true)).toBe("#ffa94d");
    expect(colorOf("orange")).toBe("#f76707");
    expect(colorOf("빨강")).toBeNull();
  });

  it("종류마다 필요한 칸과 받는 칸을 보고, 틀린 곳을 모두 모은다", () => {
    const problems = new MarkProblems();
    const marks = readMarks(
      [
        { type: "rect", x: 1, y: 2, w: 3, h: 4, color: "red", fill: "translucent" },
        { type: "arrow", from: [0, 0], to: [10, 5], both_ends: true },
        { type: "line", points: [[0, 0], [5, 5], [9, 1]] },
        { type: "text", x: 5, y: 6, text: "가 > 나", background: null },
        { type: "counter", x: 7, y: 8 },
        { type: "rect", x: 1, y: 2, w: 0, h: 4, colour: "red" },
        { type: "circle", x: 1 },
        { type: "counter", x: 1, y: 1, number: 1.5 },
        { type: "text", x: 1, y: 1, text: " " },
        { type: "arrow", from: [0, 0] },
        { type: "highlight", x: 0, y: 0, w: 5, h: 5, color: "zzz" },
      ],
      "add",
      problems,
    );
    expect(marks).toEqual([
      { type: "rect", x: 1, y: 2, w: 3, h: 4, color: "#f03e3e", fill: "translucent" },
      { type: "arrow", points: [[0, 0], [10, 5]], both_ends: true },
      { type: "line", points: [[0, 0], [5, 5], [9, 1]] },
      { type: "text", x: 5, y: 6, text: "가 > 나", background: null },
      { type: "counter", x: 7, y: 8 },
    ]);
    expect(problems.items).toEqual([
      expect.stringMatching(/^add\[5\]: rect doesn't take colour/),
      "add[5].w: must be a number greater than 0",
      expect.stringMatching(/^add\[6\]\.type: must be one of rect, ellipse/),
      "add[7].number: must be a whole number",
      "add[8].text: must be non-empty text",
      "add[9]: give from and to, or points",
      expect.stringMatching(/^add\[10\]\.color: unknown color "zzz"/),
    ]);
  });

  it("자르기는 글이나 목록으로 받고, 고치기는 대상과 바꿀 칸이 있어야 한다", () => {
    const problems = new MarkProblems();
    expect(readCrop("10, 20, 300.4, 200", "crop", problems)).toEqual({ x: 10, y: 20, w: 300, h: 200 });
    expect(readCrop([0, 0, 5, 5], "crop", problems)).toEqual({ x: 0, y: 0, w: 5, h: 5 });
    expect(readCrop(null, "crop", problems)).toBeNull();
    expect(readCrop(undefined, "crop", problems)).toBeUndefined();
    expect(readCrop([0, 0, 0, 5], "crop", problems)).toBeUndefined();
    expect(readPatch({ target: 2, color: "blue" }, "update[0]", problems)).toEqual({ target: 2, color: "blue" });
    expect(readPatch({ target: "abc" }, "update[1]", problems)).toBeUndefined();
    expect(readPatch({ target: 0, x: 1 }, "update[2]", problems)).toBeUndefined();
    expect(problems.items).toEqual(["crop: must be [x, y, w, h] with w and h greater than 0", "update[1]: has nothing to change", expect.stringMatching(/^update\[2\]\.target: must be a mark ID/)]);
  });

  it("형광펜 opacity·스포트라이트 fade 는 10~90 만 받는다", () => {
    const problems = new MarkProblems();
    expect(readMark({ type: "highlight", x: 0, y: 0, w: 10, h: 10, opacity: 50 }, "m", problems)).toEqual({ type: "highlight", x: 0, y: 0, w: 10, h: 10, opacity: 50 });
    expect(readMark({ type: "spotlight", x: 0, y: 0, w: 10, h: 10, fade: 40 }, "m", problems)).toEqual({ type: "spotlight", x: 0, y: 0, w: 10, h: 10, fade: 40 });
    expect(problems.items).toEqual([]);
    readMark({ type: "spotlight", x: 0, y: 0, w: 10, h: 10, fade: 95 }, "s", problems);
    readMark({ type: "highlight", x: 0, y: 0, w: 10, h: 10, opacity: 5 }, "h", problems);
    expect(problems.items).toEqual(["s.fade: must be from 10 to 90", "h.opacity: must be from 10 to 90"]);
  });

  it("되읽을 때 기본 불투명도가 아닌 형광펜만 opacity 를, 스포트라이트는 fade 를 보인다", () => {
    const views = markViews([
      { id: "h1", type: "line", x: 12, y: 12, points: [[0, 0], [76, 0]], strokeWidth: 24, strokeColor: "#ffe600", opacity: 35, customData: { devnote: "highlight" } },
      { id: "h2", type: "line", x: 12, y: 12, points: [[0, 0], [76, 0]], strokeWidth: 24, strokeColor: "#ffe600", opacity: 65, customData: { devnote: "highlight" } },
      { id: "sp", type: "rectangle", x: 1, y: 2, width: 30, height: 40, customData: { devnote: "spotlight", strength: 70 } },
    ]);
    expect(views.map((view) => ("opacity" in view ? view.opacity : null))).toEqual([null, 65, null]);
    expect(views[2]).toEqual({ id: "sp", type: "spotlight", x: 1, y: 2, w: 30, h: 40, fade: 70 });
  });

  it("표시 하나를 읽을 때 칸이 틀리면 undefined", () => {
    const problems = new MarkProblems();
    expect(readMark({ type: "blur", x: 0, y: 0, w: 10, h: 10, strength: 4 }, "m", problems)).toEqual({ type: "blur", x: 0, y: 0, w: 10, h: 10, strength: 4 });
    expect(readMark("rect", "m", problems)).toBeUndefined();
    expect(problems.items).toHaveLength(1);
  });
});

/** 편집기가 저장하는 모양의 요소들(필요한 칸만) */
const ELEMENTS: SceneElement[] = [
  { id: "box", type: "rectangle", x: 10, y: 20, width: 100, height: 40, strokeColor: "#f03e3e", strokeWidth: 3, strokeStyle: "dashed", backgroundColor: "#f03e3e40" },
  { id: "c1", type: "ellipse", x: 0, y: 0, width: 26, height: 26, strokeColor: "#f03e3e", backgroundColor: "#f03e3e", strokeWidth: 1, groupIds: ["g1"], customData: { devnote: "counter" } },
  { id: "c1t", type: "text", x: 8, y: 5, text: "1", strokeColor: "#ffffff", groupIds: ["g1"], customData: { devnote: "counter" } },
  { id: "c2", type: "ellipse", x: 100, y: 100, width: 26, height: 26, strokeColor: "#1c7ed6", backgroundColor: "#1c7ed6", strokeWidth: 1, groupIds: ["g2"], customData: { devnote: "counter" } },
  { id: "c2t", type: "text", x: 108, y: 105, text: "2", strokeColor: "#ffffff", groupIds: ["g2"], customData: { devnote: "counter" } },
  { id: "tb", type: "rectangle", x: 200, y: 50, width: 120, height: 33, strokeColor: "transparent", backgroundColor: "#ffffff", strokeWidth: 1.5, boundElements: [{ type: "text", id: "tbt" }], customData: { devnote: "textbox" } },
  { id: "tbt", type: "text", x: 205, y: 55, text: "줄 바꿈된\n글", originalText: "줄 바꿈된 글", fontSize: 18, strokeColor: "#212529", textAlign: "center", containerId: "tb" },
  { id: "hl", type: "line", x: 312, y: 212, points: [[0, 0], [276, 0]], strokeWidth: 24, strokeColor: "#ffe600", customData: { devnote: "highlight" } },
  { id: "ar", type: "arrow", x: 50, y: 60, points: [[0, 0], [30, -20]], strokeColor: "#1c7ed6", strokeWidth: 3, startArrowhead: null, endArrowhead: "triangle" },
  { id: "pen", type: "freedraw", x: 5, y: 5, points: [[0, 0], [10, 4], [20, 2]], strokeColor: "#000000", strokeWidth: 1 },
  { id: "mz", type: "rectangle", x: 400, y: 0, width: 60, height: 20, customData: { devnote: "mosaic", strength: 14 } },
  { id: "gone", type: "rectangle", x: 0, y: 0, width: 5, height: 5, isDeleted: true },
];

describe("장면 요소 → AI 표시", () => {
  it("번호·텍스트 상자는 요소 둘을 표시 하나로, 형광 띠는 덮는 상자로 읽는다", () => {
    expect(markViews(ELEMENTS)).toEqual([
      { id: "box", type: "rect", x: 10, y: 20, w: 100, h: 40, color: "#f03e3e", width: 3, line: "dashed", fill: "translucent", fill_color: "#f03e3e" },
      { id: "c1", type: "counter", x: 13, y: 13, number: 1, size: 13, color: "#f03e3e", text_color: "#ffffff" },
      { id: "c2", type: "counter", x: 113, y: 113, number: 2, size: 13, color: "#1c7ed6", text_color: "#ffffff" },
      { id: "tb", type: "text", x: 200, y: 50, w: 120, h: 33, text: "줄 바꿈된 글", size: 18, color: "#212529", background: "#ffffff", border: null, align: "center", valign: "middle" },
      { id: "hl", type: "highlight", x: 300, y: 200, w: 300, h: 24, color: "#ffe600" },
      { id: "ar", type: "arrow", points: [[50, 60], [80, 40]], color: "#1c7ed6", width: 3, line: "solid", both_ends: false, head: "triangle" },
      { id: "pen", type: "other", kind: "pen", x: 5, y: 5, w: 20, h: 4 },
      { id: "mz", type: "mosaic", x: 400, y: 0, w: 60, h: 20, strength: 14 },
    ]);
  });

  it("번호로 가리키면 그 동그라미를, 딸린 글 ID 로 가리키면 그 주인을 찾는다", () => {
    expect(resolveTarget(ELEMENTS, 2).id).toBe("c2");
    expect(resolveTarget(ELEMENTS, "tbt").id).toBe("tb");
    expect(resolveTarget(ELEMENTS, "c1t").id).toBe("c1");
    expect(() => resolveTarget(ELEMENTS, 7)).toThrow("no counter numbered 7");
    expect(() => resolveTarget(ELEMENTS, "gone")).toThrow("no mark with ID gone");
    const twice = [...ELEMENTS, { ...ELEMENTS[3], id: "c3", groupIds: ["g3"] }, { ...ELEMENTS[4], id: "c3t", groupIds: ["g3"] }] as SceneElement[];
    expect(() => resolveTarget(twice, 2)).toThrow("2 counters are numbered 2");
    expect(nextCounterValue(ELEMENTS)).toBe(3);
  });
});
