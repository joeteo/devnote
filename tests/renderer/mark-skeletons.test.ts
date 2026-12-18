import { describe, expect, it } from "vitest";
import { LANDSCAPE_NOTE_WIDTH, NOTE_WIDTH } from "../../src/shared/render/note-width.js";
import { highlightBand, markSkeletons } from "../../src/renderer/image-editor/mark-skeletons.js";
import { DEFAULT_HIGHLIGHT_OPACITY } from "../../src/shared/scene/marks.js";

// 노트 폭(720px) 이하와 그 두 배
const SMALL = { w: 700, h: 600 };
const LARGE = { w: 1440, h: 810 };

describe("AI 표시 → 편집기 요소 뼈대", () => {
  it("빠진 스타일은 편집기 기본값을 그림 크기에 맞춰 쓴다", () => {
    const [small] = markSkeletons({ type: "rect", x: 1, y: 2, w: 30, h: 40 }, SMALL, 1, "g", NOTE_WIDTH);
    const [large] = markSkeletons({ type: "rect", x: 1, y: 2, w: 30, h: 40 }, LARGE, 1, "g", NOTE_WIDTH);
    expect(small).toMatchObject({ type: "rectangle", strokeColor: "#f03e3e", strokeWidth: 2, strokeStyle: "solid", backgroundColor: "transparent", roughness: 0, roundness: null });
    expect(large).toMatchObject({ strokeWidth: 4 });
    // 가로 노트는 1080px 까지 보이므로 같은 그림에서 덜 키운다
    const [wide] = markSkeletons({ type: "rect", x: 1, y: 2, w: 30, h: 40 }, LARGE, 1, "g", LANDSCAPE_NOTE_WIDTH);
    expect(wide).toMatchObject({ strokeWidth: 2.67 });
    const [filled] = markSkeletons({ type: "ellipse", x: 0, y: 0, w: 5, h: 5, color: "#1c7ed6", fill: "translucent" }, SMALL, 1, "g", NOTE_WIDTH);
    expect(filled).toMatchObject({ type: "ellipse", backgroundColor: "#1c7ed640" });
  });

  it("화살표 머리는 선 굵기의 3배로 보이고, 아주 얇은 선은 1.5px 선의 머리를 단다", () => {
    const ratio = (width: number, base: typeof SMALL): unknown => {
      const [arrow] = markSkeletons({ type: "arrow", points: [[0, 0], [90, 0]], width }, base, 1, "g", NOTE_WIDTH);
      return (arrow as { customData?: { headRatio?: number } }).customData?.headRatio;
    };
    expect([2, 5, 12].map((width) => ratio(width, SMALL))).toEqual([3, 3, 3]);
    expect(ratio(0.5, SMALL)).toBe(9);
    expect(ratio(1, LARGE)).toBe(9);
  });

  it("화살표는 첫 점을 기준으로 상대 점을 두고, 양쪽 머리를 고른다", () => {
    const [arrow] = markSkeletons({ type: "arrow", points: [[100, 50], [40, 90]], both_ends: true }, SMALL, 1, "g", NOTE_WIDTH);
    expect(arrow).toMatchObject({ type: "arrow", x: 100, y: 50, points: [[0, 0], [-60, 40]], startArrowhead: "triangle", endArrowhead: "triangle" });
  });

  it("형광 띠는 상자를 덮게 굵기와 끝을 잡는다(가로·세로)", () => {
    expect(highlightBand(100, 200, 300, 24)).toEqual({ band: 24, points: [[112, 212], [388, 212]] });
    expect(highlightBand(10, 0, 20, 100)).toEqual({ band: 20, points: [[20, 10], [20, 90]] });
    const [band] = markSkeletons({ type: "highlight", x: 100, y: 200, w: 300, h: 24 }, SMALL, 1, "g", NOTE_WIDTH);
    expect(band).toMatchObject({ type: "line", strokeWidth: 24, opacity: DEFAULT_HIGHLIGHT_OPACITY, strokeColor: "#ffe600", customData: { devnote: "highlight" } });
  });

  it("번호는 빠진 번호를 받은 값으로 매기고, 가리기는 세기를 그림 크기에 맞춘다", () => {
    const counter = markSkeletons({ type: "counter", x: 50, y: 50 }, SMALL, 4, "grp", NOTE_WIDTH);
    expect(counter.map((part) => [part.type, part["text"] ?? null, part["groupIds"]])).toEqual([["ellipse", null, ["grp"]], ["text", "4", ["grp"]]]);
    const [mosaic] = markSkeletons({ type: "mosaic", x: 0, y: 0, w: 10, h: 10 }, LARGE, 1, "g", NOTE_WIDTH);
    expect(mosaic).toMatchObject({ customData: { devnote: "mosaic", strength: 28 } });
  });

  it("점을 준 꺾인 직선은 그 길 그대로 두라고 표시하고, 두 점 직선·묶인 선은 표시하지 않는다", () => {
    const drawn = (points: [number, number][]): unknown => (markSkeletons({ type: "arrow", points, label: "경로" }, SMALL, 1, "g", NOTE_WIDTH)[0]?.["customData"] as { drawnRoute?: unknown }).drawnRoute;
    expect(drawn([[0, 0], [50, 0], [50, 40]])).toBe(true);
    expect(drawn([[0, 0], [50, 40]])).toBeUndefined();
  });

  it("형광펜은 준 불투명도를, 스포트라이트는 그림 크기와 상관없이 옅게 하는 정도(%)를 쓴다", () => {
    const [band] = markSkeletons({ type: "highlight", x: 0, y: 0, w: 100, h: 20, opacity: 60 }, SMALL, 1, "g", NOTE_WIDTH);
    expect(band).toMatchObject({ opacity: 60 });
    const [light] = markSkeletons({ type: "spotlight", x: 0, y: 0, w: 10, h: 10 }, LARGE, 1, "g", NOTE_WIDTH);
    expect(light).toMatchObject({ customData: { devnote: "spotlight", strength: 60 } });
    const [faded] = markSkeletons({ type: "spotlight", x: 0, y: 0, w: 10, h: 10, fade: 75 }, LARGE, 1, "g", NOTE_WIDTH);
    expect(faded).toMatchObject({ customData: { devnote: "spotlight", strength: 75 } });
  });

  it("글 상자는 상자에 글을 달고, 빠진 테두리·배경은 없음이다", () => {
    const [box] = markSkeletons({ type: "text", x: 5, y: 6, text: "설명", border: "#f03e3e" }, SMALL, 1, "g", NOTE_WIDTH);
    expect(box).toMatchObject({ type: "rectangle", strokeColor: "#f03e3e", backgroundColor: "transparent", customData: { devnote: "textbox" }, label: { text: "설명", fontSize: 18, textAlign: "center", verticalAlign: "middle" } });
  });
});
