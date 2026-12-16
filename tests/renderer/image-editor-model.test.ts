import { describe, expect, it } from "vitest";
import type { SceneV1 } from "../../src/shared/scene/index.js";
import { effectRegions, effectsKey } from "../../src/renderer/image-editor/effects.js";
import { EFFECT_BACKGROUND, migrateV1 } from "../../src/renderer/image-editor/migrate-v1.js";
import { levelOf, levelValue, translucent, withRecentColor, DEFAULT_STYLE } from "../../src/renderer/image-editor/style.js";
import { imageScale } from "../../src/shared/scene/mark-units.js";
import { LANDSCAPE_NOTE_WIDTH, NOTE_WIDTH } from "../../src/shared/render/note-width.js";

const V1: SceneV1 = {
  version: 1,
  base: { w: 1640, h: 920 },
  crop: { x: 120, y: 60, w: 1400, h: 800 },
  shapes: [
    { type: "rect", x: 120, y: 80, w: 300, h: 90, stroke: "#f03e3e", width: 3, fill: "#f03e3e", fillOpacity: 0.18 },
    { type: "arrow", points: [[500, 300], [620, 220]], stroke: "#1c7ed6", width: 3 },
    { type: "highlight", x: 100, y: 400, w: 420, h: 28, fill: "#ffe600", opacity: 0.4 },
    { type: "text", x: 640, y: 200, text: "여기를 체크", size: 18, color: "#1c7ed6", background: "#ffffff" },
    { type: "counter", cx: 180, cy: 140, value: 3, fill: "#f03e3e", textColor: "#ffffff", size: 16 },
    { type: "mosaic", x: 900, y: 60, w: 240, h: 40, block: 12 },
  ],
};

describe("버전 1 장면 바꾸기", () => {
  const migrated = migrateV1(V1);

  it("원본 크기·자르기는 그대로 두고, 도형마다 같은 모양의 엔진 요소 뼈대를 만든다", () => {
    expect(migrated.base).toEqual(V1.base);
    expect(migrated.crop).toEqual(V1.crop);
    expect(migrated.skeletons.map((skeleton) => skeleton.type)).toEqual(["rectangle", "arrow", "rectangle", "rectangle", "ellipse", "text", "rectangle"]);
  });

  it("반투명 채우기는 색 뒤에 불투명도를 붙이고, 화살표 점은 시작점 기준이다", () => {
    expect(migrated.skeletons[0]).toMatchObject({ backgroundColor: "#f03e3e2e", strokeColor: "#f03e3e", roughness: 0 });
    expect(migrated.skeletons[1]).toMatchObject({ x: 500, y: 300, points: [[0, 0], [120, -80]], endArrowhead: "arrow" });
  });

  it("배경 있는 글자는 글상자(customData textbox), 번호는 동그라미와 숫자를 한 묶음으로, 모자이크는 보이지 않는 영역으로", () => {
    expect(migrated.skeletons[3]).toMatchObject({ customData: { devnote: "textbox" }, label: { text: "여기를 체크", strokeColor: "#1c7ed6" } });
    const [circle, label] = [migrated.skeletons[4], migrated.skeletons[5]];
    expect(circle).toMatchObject({ customData: { devnote: "counter" }, width: 32, height: 32, backgroundColor: "#f03e3e" });
    expect(label).toMatchObject({ text: "3", customData: { devnote: "counter" } });
    expect(circle?.["groupIds"]).toEqual(label?.["groupIds"]);
    expect(migrated.skeletons[6]).toMatchObject({ strokeColor: "transparent", backgroundColor: EFFECT_BACKGROUND, customData: { devnote: "mosaic", strength: 12 } });
  });
});

describe("가리기 영역", () => {
  it("모자이크·블러 요소만 영역이 되고, 거꾸로 끈 폭도 바르게 잡는다. 지운 것은 빠진다", () => {
    const elements = [
      { id: "a", type: "rectangle", x: 100, y: 50, width: -40, height: 20, customData: { devnote: "mosaic", strength: 10 } },
      { id: "b", type: "rectangle", x: 0, y: 0, width: 10, height: 10, customData: { devnote: "blur", strength: 8 }, isDeleted: true },
      { id: "c", type: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    ];
    const regions = effectRegions(elements);
    expect(regions).toEqual([{ kind: "mosaic", x: 60, y: 50, w: 40, h: 20, strength: 10 }]);
    expect(effectsKey(regions)).toBe(effectsKey([{ kind: "mosaic", x: 60.2, y: 49.9, w: 40, h: 20, strength: 10 }]));
  });
});

describe("스타일 값", () => {
  it("굵기·크기는 노트 폭(세로 720px, 가로 1080px) 기준이고 더 넓은 그림에서는 폭에 비례해 커진다", () => {
    expect(imageScale({ w: 700, h: 400 }, NOTE_WIDTH)).toBe(1);
    expect(imageScale({ w: 1440, h: 800 }, NOTE_WIDTH)).toBe(2);
    // 노트는 폭으로만 줄이므로 세로로 긴 그림은 키우지 않는다
    expect(imageScale({ w: 500, h: 3000 }, NOTE_WIDTH)).toBe(1);
    // 가로 노트는 1080px 까지 줄이지 않는다
    expect(imageScale({ w: 1000, h: 600 }, LANDSCAPE_NOTE_WIDTH)).toBe(1);
    expect(imageScale({ w: 2160, h: 800 }, LANDSCAPE_NOTE_WIDTH)).toBe(2);
    expect(levelValue("width", 4, 1)).toBe(2);
    expect(levelValue("width", 4, 2)).toBe(4);
    expect(levelOf("width", 4, 2)).toBe(4);
    expect(levelValue("width", 1, 1)).toBe(0.75);
  });

  it("반투명은 25%, 최근 색은 앞에 8개까지", () => {
    expect(translucent("#f03e3e")).toBe("#f03e3e40");
    let style = DEFAULT_STYLE;
    for (let index = 0; index < 10; index += 1) style = withRecentColor(style, `#00000${index}`);
    style = withRecentColor(style, "#000003");
    expect(style.recentColors).toHaveLength(8);
    expect(style.recentColors[0]).toBe("#000003");
  });
});
