import type { SceneV1, SceneV2, Shape } from "@shared/scene/index.js";

/**
 * 버전 1 장면(앱이 직접 그리던 도형)을 같은 모양의 Excalidraw 요소 뼈대로 바꾼다(설계서 5절).
 * 뼈대는 convertToExcalidrawElements 가 완전한 요소로 채운다. 여기는 DOM 없이 도는 순수 변환이다.
 */

export type Skeleton = Readonly<Record<string, unknown>> & { readonly type: string; readonly x: number; readonly y: number };

/** #rrggbb 에 불투명도를 붙인다 */
function withAlpha(hex: string, opacity: number | undefined): string {
  if (opacity === undefined || opacity >= 1) return hex;
  return `${hex}${Math.round(opacity * 255).toString(16).padStart(2, "0")}`;
}

const COMMON = { roughness: 0, fillStyle: "solid", strokeStyle: "solid", opacity: 100 } as const;
/** 가리기 영역은 보이지 않지만 안쪽을 눌러도 고를 수 있게 거의 투명한 바탕을 깐다 */
export const EFFECT_BACKGROUND = "#ffffff01";
const FONT_FAMILY_SANS = 2;
const HANGUL = /[ㄱ-힝]/;

/** 글자 폭 어림. 한글은 글자 크기만큼, 나머지는 그 0.6 배쯤 */
function textWidth(text: string, size: number): number {
  return Math.max(...text.split("\n").map((line) => [...line].reduce((sum, character) => sum + (HANGUL.test(character) ? size : size * 0.6), 0)));
}

function shapeSkeletons(shape: Shape, index: number): Skeleton[] {
  switch (shape.type) {
    case "rect":
      return [{ ...COMMON, type: "rectangle", x: shape.x, y: shape.y, width: shape.w, height: shape.h, roundness: null, strokeColor: shape.stroke ?? "transparent", strokeWidth: shape.width, backgroundColor: shape.fill === null ? "transparent" : withAlpha(shape.fill, shape.fillOpacity) }];
    case "ellipse":
      return [{ ...COMMON, type: "ellipse", x: shape.cx - shape.rx, y: shape.cy - shape.ry, width: shape.rx * 2, height: shape.ry * 2, strokeColor: shape.stroke ?? "transparent", strokeWidth: shape.width, backgroundColor: shape.fill === null ? "transparent" : withAlpha(shape.fill, shape.fillOpacity) }];
    case "line":
    case "arrow": {
      const [first] = shape.points;
      if (first === undefined) return [];
      return [{
        ...COMMON,
        type: shape.type,
        x: first[0],
        y: first[1],
        points: shape.points.map(([x, y]) => [x - first[0], y - first[1]]),
        strokeColor: shape.stroke,
        strokeWidth: shape.width,
        roundness: null,
        startArrowhead: null,
        endArrowhead: shape.type === "arrow" ? "arrow" : null,
      }];
    }
    case "pen": {
      const [first] = shape.points;
      if (first === undefined) return [];
      return [{ ...COMMON, type: "freedraw", x: first[0], y: first[1], points: shape.points.map(([x, y]) => [x - first[0], y - first[1]]), pressures: [], simulatePressure: true, strokeColor: shape.stroke, strokeWidth: shape.width / 3.5 }];
    }
    case "highlight":
      return [{ ...COMMON, type: "rectangle", x: shape.x, y: shape.y, width: shape.w, height: shape.h, roundness: null, strokeColor: "transparent", strokeWidth: 1, backgroundColor: withAlpha(shape.fill, shape.opacity) }];
    case "text": {
      const label = { text: shape.text, fontSize: shape.size, strokeColor: shape.color, fontFamily: FONT_FAMILY_SANS, textAlign: "left", verticalAlign: "middle" };
      const padding = shape.size * 0.4;
      const lines = shape.text.split("\n").length;
      return [{
        ...COMMON,
        type: "rectangle",
        x: shape.x - padding,
        y: shape.y - padding,
        width: textWidth(shape.text, shape.size) + padding * 2 + 4,
        height: lines * shape.size * 1.25 + padding * 2,
        roundness: null,
        strokeColor: "transparent",
        strokeWidth: 1,
        backgroundColor: shape.background === null ? "transparent" : withAlpha(shape.background, shape.backgroundOpacity),
        label,
        customData: { devnote: "textbox" },
      }];
    }
    case "counter": {
      // 동그라미와 숫자를 한 묶음으로. 숫자 자리는 엔진이 글자를 잰 뒤 가운데로 옮긴다(centerCounterLabels)
      const group = `counter-${index}`;
      return [
        { ...COMMON, type: "ellipse", x: shape.cx - shape.size, y: shape.cy - shape.size, width: shape.size * 2, height: shape.size * 2, strokeColor: shape.fill, strokeWidth: 1, backgroundColor: shape.fill, groupIds: [group], customData: { devnote: "counter" } },
        { ...COMMON, type: "text", x: shape.cx, y: shape.cy, text: String(shape.value), fontSize: shape.size * 1.1, fontFamily: FONT_FAMILY_SANS, textAlign: "center", strokeColor: shape.textColor, groupIds: [group], customData: { devnote: "counter" } },
      ];
    }
    case "mosaic":
    case "blur":
      return [{
        ...COMMON,
        type: "rectangle",
        x: shape.x,
        y: shape.y,
        width: shape.w,
        height: shape.h,
        roundness: null,
        strokeColor: "transparent",
        strokeWidth: 1,
        backgroundColor: EFFECT_BACKGROUND,
        customData: { devnote: shape.type, strength: shape.type === "mosaic" ? shape.block : shape.radius },
      }];
  }
}

export interface MigratedScene {
  readonly base: SceneV2["base"];
  readonly crop: SceneV2["crop"];
  readonly skeletons: readonly Skeleton[];
}

export function migrateV1(scene: SceneV1): MigratedScene {
  return { base: scene.base, crop: scene.crop, skeletons: scene.shapes.flatMap((shape, index) => shapeSkeletons(shape, index)) };
}
