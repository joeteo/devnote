import { createElement } from "react";

/**
 * 흐름도·상태 도형 아이콘. Mermaid 가 그리는 모양과 같게 그린다(시작·끝은 알약, 육각형은 옆으로 긴 육각형 등).
 * 왼쪽 도구 막대(React)와 Visimer 의 모양·참여자 종류 메뉴(문자열)가 같은 그림을 쓴다. 그림은 데이터 하나로 두고 둘 다 여기서 만든다.
 */

export type ShapeIconId = "rect" | "round" | "stadium" | "diamond" | "hexagon" | "circle" | "cylinder" | "subroutine" | "actor";

type Part = readonly [tag: "rect" | "path" | "circle" | "ellipse", attributes: Readonly<Record<string, string>>];


const SHAPES: Readonly<Record<ShapeIconId, readonly Part[]>> = {
  rect: [["rect", { x: "3", y: "6", width: "18", height: "12", rx: "0.5" }]],
  round: [["rect", { x: "3", y: "6", width: "18", height: "12", rx: "3.5" }]],
  stadium: [["rect", { x: "2", y: "7", width: "20", height: "10", rx: "5" }]],
  diamond: [["path", { d: "M12 3 21 12 12 21 3 12Z" }]],
  hexagon: [["path", { d: "M6.5 6h11l4 6-4 6h-11l-4-6Z" }]],
  circle: [["circle", { cx: "12", cy: "12", r: "8" }]],
  cylinder: [
    ["ellipse", { cx: "12", cy: "6.5", rx: "7", ry: "2.5" }],
    ["path", { d: "M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" }],
  ],
  subroutine: [
    ["rect", { x: "3", y: "6", width: "18", height: "12", rx: "0.5" }],
    ["path", { d: "M6 6v12M18 6v12" }],
  ],
  actor: [
    ["circle", { cx: "12", cy: "5.5", r: "2.5" }],
    ["path", { d: "M12 8v7M7 11h10M12 15l-4 6M12 15l4 6" }],
  ],
};

const SVG_ATTRIBUTES = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linejoin": "round", "aria-hidden": "true" } as const;

/** Visimer 메뉴(React 밖)에 넣을 그림 */
export function shapeIconSvg(shape: ShapeIconId, size: number): string {
  const attributes = (pairs: Readonly<Record<string, string>>): string =>
    Object.entries(pairs)
      .map(([name, value]) => ` ${name}="${value}"`)
      .join("");
  const parts = SHAPES[shape].map(([tag, pairs]) => `<${tag}${attributes(pairs)}/>`).join("");
  return `<svg${attributes({ ...SVG_ATTRIBUTES, width: String(size), height: String(size) })}>${parts}</svg>`;
}

/** 도구 막대 버튼 아이콘. lucide 아이콘과 같은 자리에 쓴다 */
export function shapeIcon(shape: ShapeIconId) {
  return function ShapeIcon({ size = 17 }: { readonly size?: number }) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true">
        {SHAPES[shape].map(([tag, pairs], index) => createElement(tag, { key: index, ...pairs }))}
      </svg>
    );
  };
}
