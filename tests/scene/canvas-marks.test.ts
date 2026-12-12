import { describe, expect, it } from "vitest";
import { MarkProblems, readMarks } from "@shared/scene/marks.js";
import { markViews } from "@shared/scene/mark-views.js";
import type { SceneElement } from "@shared/scene/index.js";

describe("캔버스 표시 형식", () => {
  it("도형 이름·글자·마름모와 도형에 묶인 연결선을 읽는다", () => {
    const problems = new MarkProblems();
    const marks = readMarks(
      [
        { type: "rect", id: "codec", x: 0, y: 0, w: 100, h: 50, label: "Codec", rounded: true, valign: "top" },
        { type: "diamond", id: "check", x: 200, y: 0, w: 80, h: 80 },
        { type: "arrow", from: "codec", to: { id: "check", side: "left" }, kind: "elbow", label: "PCM" },
        { type: "line", from: [0, 0], to: "check", kind: "curved", bend: 0.2 },
        { type: "arrow", from: { id: "codec", side: "bottom", at: 0.25 }, to: "check" },
      ],
      "add",
      problems,
    );
    expect(problems.items).toEqual([]);
    expect(marks).toEqual([
      { type: "rect", id: "codec", x: 0, y: 0, w: 100, h: 50, label: "Codec", rounded: true, valign: "top" },
      { type: "diamond", id: "check", x: 200, y: 0, w: 80, h: 80 },
      { type: "arrow", points: [[0, 0], [0, 0]], start: { id: "codec" }, end: { id: "check", side: "left" }, kind: "elbow", label: "PCM" },
      { type: "line", points: [[0, 0], [0, 0]], end: { id: "check" }, kind: "curved", bend: 0.2 },
      { type: "arrow", points: [[0, 0], [0, 0]], start: { id: "codec", side: "bottom", at: 0.25 }, end: { id: "check" } },
    ]);
  });

  it("이름·변·종류가 틀리거나 점과 끝을 함께 주면 알린다", () => {
    const problems = new MarkProblems();
    readMarks(
      [
        { type: "rect", id: "has space", x: 0, y: 0, w: 1, h: 1 },
        { type: "arrow", from: { id: "a", side: "middle" }, to: "b" },
        { type: "arrow", from: { id: "a", side: "top", at: 2 }, to: { id: "b", at: 0.5 } },
        { type: "arrow", from: "a", to: "b", kind: "zigzag" },
        { type: "arrow", from: "a", to: "b", bend: 0.3 },
        { type: "arrow", from: "a", to: "b", points: [[0, 0], [1, 1]] },
        { type: "ellipse", x: 0, y: 0, w: 1, h: 1, rounded: true },
      ],
      "add",
      problems,
    );
    expect(problems.items).toEqual([
      "add[0].id: must be 1-64 letters, digits, _ . : or -",
      "add[1].from.side: must be one of top, right, bottom, left",
      "add[2].from.at: must be a number from 0 to 1",
      "add[2].to.at: needs side",
      "add[3].kind: must be one of straight, elbow, curved",
      'add[4].bend: only works with "kind": "curved"',
      "add[5]: give either points or from and to, not both",
      "add[6]: ellipse doesn't take rounded (it takes type, id, color, x, y, w, h, width, line, fill, fill_color, label, size, text_color, align, valign)",
    ]);
  });

  it("묶인 연결선·도형 글자·머리 없는 연결선을 표시로 읽는다", () => {
    const elements = [
      { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 50, strokeColor: "#1c7ed6", strokeWidth: 2, backgroundColor: "transparent", roundness: { type: 3 } },
      { id: "at", type: "text", x: 10, y: 10, text: "Codec", originalText: "Codec", fontSize: 18, strokeColor: "#212529", textAlign: "center", verticalAlign: "top", containerId: "a" },
      { id: "b", type: "diamond", x: 200, y: 0, width: 80, height: 80, strokeColor: "#1c7ed6", strokeWidth: 2, backgroundColor: "transparent", roundness: null },
      { id: "l", type: "arrow", x: 104, y: 25, points: [[0, 0], [92, 15]], strokeColor: "#1c7ed6", strokeWidth: 2, startArrowhead: null, endArrowhead: null, startBinding: { elementId: "a" }, endBinding: { elementId: "b" }, customData: { devnote: "line", connector: "curved", sides: [null, "left"], spots: [null, 0.75], curve: [[0.5, 0.2]] } },
    ] as unknown as SceneElement[];
    expect(markViews(elements)).toEqual([
      { id: "a", type: "rect", x: 0, y: 0, w: 100, h: 50, color: "#1c7ed6", width: 2, line: "solid", fill: "none", rounded: true, label: "Codec", size: 18, text_color: "#212529", align: "center", valign: "top" },
      { id: "b", type: "diamond", x: 200, y: 0, w: 80, h: 80, color: "#1c7ed6", width: 2, line: "solid", fill: "none" },
      { id: "l", type: "line", points: [[104, 25], [196, 40]], color: "#1c7ed6", width: 2, line: "solid", kind: "curved", from: { id: "a" }, to: { id: "b", side: "left", at: 0.75 }, bend: 0.2 },
    ]);
  });
});
