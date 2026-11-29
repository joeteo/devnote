import { describe, expect, it } from "vitest";
import { emptyScene, parseScene, serializeScene, type Scene } from "@shared/scene/index.js";

const FULL: Scene = {
  version: 1,
  base: { w: 1640, h: 920 },
  crop: { x: 120, y: 60, w: 1400, h: 800 },
  shapes: [
    { type: "rect", x: 120, y: 80, w: 300, h: 90, stroke: "#f03e3e", width: 3, fill: null },
    { type: "rect", x: 60, y: 420, w: 260, h: 70, stroke: null, width: 3, fill: "#f03e3e", fillOpacity: 0.18 },
    { type: "ellipse", cx: 520, cy: 300, rx: 90, ry: 54, stroke: "#1c7ed6", width: 3, fill: null },
    { type: "line", points: [[200, 600], [640, 600]], stroke: "#212529", width: 2 },
    { type: "arrow", points: [[500, 300], [620, 220]], stroke: "#1c7ed6", width: 3 },
    { type: "pen", points: [[700, 500], [712, 488], [726, 494]], stroke: "#f76707", width: 3 },
    { type: "highlight", x: 100, y: 400, w: 420, h: 28, fill: "#ffe600", opacity: 0.4 },
    { type: "text", x: 640, y: 200, text: "여기를 체크", size: 18, color: "#1c7ed6", background: "#ffffff" },
    { type: "counter", cx: 180, cy: 140, value: 1, fill: "#f03e3e", textColor: "#ffffff", size: 16 },
    { type: "mosaic", x: 900, y: 60, w: 240, h: 40, block: 12 },
    { type: "blur", x: 900, y: 120, w: 240, h: 40, radius: 12 },
  ],
};

describe("장면 읽기", () => {
  it("설계서 예시의 모든 도형을 왕복한다", () => {
    const parsed = parseScene(serializeScene(FULL));
    expect(parsed.ok && parsed.scene).toEqual(FULL);
  });

  it("빈 장면", () => {
    expect(parseScene(serializeScene(emptyScene(10, 20))).ok).toBe(true);
  });

  it("도형 하나라도 틀리면 장면 전체를 거부한다", () => {
    const broken = { ...FULL, shapes: [...FULL.shapes, { type: "rect", x: 0, y: 0, w: -1, h: 1, stroke: null, width: 1, fill: null }] };
    const parsed = parseScene(JSON.stringify(broken));
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.reason).toContain("12번째");
  });

  it("모르는 도형·색 형식·버전을 거부한다", () => {
    expect(parseScene(JSON.stringify({ ...FULL, shapes: [{ type: "star" }] })).ok).toBe(false);
    expect(parseScene(JSON.stringify({ ...FULL, shapes: [{ ...FULL.shapes[0], stroke: "red" }] })).ok).toBe(false);
    expect(parseScene(JSON.stringify({ ...FULL, version: 2 })).ok).toBe(false);
    expect(parseScene("{").ok).toBe(false);
  });
});
