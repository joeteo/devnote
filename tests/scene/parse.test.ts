import { describe, expect, it } from "vitest";
import { setActiveLocale } from "@shared/i18n/index.js";
import { PALETTE, emptyScene, isEditedPhoto, parseScene, sceneText, serializeScene, type SceneV1, type SceneV2 } from "@shared/scene/index.js";

const FULL: SceneV1 = {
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
    expect(parseScene(JSON.stringify({ ...FULL, version: 3 })).ok).toBe(false);
    expect(parseScene("{").ok).toBe(false);
  });
});

describe("장면 읽기(버전 2)", () => {
  const V2: SceneV2 = {
    version: 2,
    base: { w: 800, h: 600 },
    crop: null,
    elements: [
      { id: "a", type: "rectangle", x: 10, y: 20, width: 100, height: 50, strokeColor: "#f03e3e" },
      { id: "b", type: "text", x: 30, y: 40, text: "글", customData: { devnote: "textbox" } },
    ],
  };

  it("요소를 그대로 왕복하고, 빈 장면은 버전 2 다", () => {
    const parsed = parseScene(serializeScene(V2));
    expect(parsed.ok && parsed.scene).toEqual(V2);
    expect(emptyScene(10, 20)).toEqual({ version: 2, base: { w: 10, h: 20 }, crop: null, elements: [] });
  });

  it("원본 이미지·모르는 종류·좌표 없는 요소를 거부한다", () => {
    expect(parseScene(JSON.stringify({ ...V2, elements: [{ id: "i", type: "image", x: 0, y: 0 }] })).ok).toBe(false);
    expect(parseScene(JSON.stringify({ ...V2, elements: [{ id: "x", type: "rectangle" }] })).ok).toBe(false);
    expect(parseScene(JSON.stringify({ ...V2, elements: "x" })).ok).toBe(false);
  });
});

describe("편집한 사진", () => {
  it("표시나 자르기가 있는 사진만 원본과 다르다. 캔버스는 아니다", () => {
    const blank = emptyScene(100, 80);
    expect(isEditedPhoto(blank)).toBe(false);
    expect(isEditedPhoto({ ...blank, crop: { x: 0, y: 0, w: 50, h: 50 } })).toBe(true);
    expect(isEditedPhoto({ ...blank, elements: [{ id: "a", type: "rectangle" }] })).toBe(true);
    expect(isEditedPhoto({ ...emptyScene(100, 80, true), elements: [{ id: "a", type: "rectangle" }], crop: { x: 0, y: 0, w: 50, h: 50 } })).toBe(false);
  });
});

describe("장면 문구의 언어", () => {
  it("거부 까닭과 팔레트 색 이름이 화면 언어를 따른다", () => {
    setActiveLocale("en");
    try {
      const parsed = parseScene(JSON.stringify({ ...FULL, shapes: [{ type: "star" }] }));
      expect(!parsed.ok && parsed.reason).toBe("shape 1 is invalid");
      expect(PALETTE.map((color) => sceneText().paletteColorName(color.id))).toContain("Red");
    } finally {
      setActiveLocale("ko");
    }
    expect(sceneText().paletteColorName("red")).toBe("빨강");
  });
});
