import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * 흐름도·상태 도형 아이콘. Mermaid 가 그리는 모양과 같게 그린다(시작·끝은 알약, 육각형은 옆으로 긴 육각형 등).
 * 왼쪽 도구 막대와 Visimer 의 모양 메뉴가 같은 그림을 쓴다.
 */

export type ShapeIconId = "rect" | "round" | "stadium" | "diamond" | "hexagon" | "circle" | "cylinder" | "subroutine";

const SHAPES: Readonly<Record<ShapeIconId, ReactNode>> = {
  rect: <rect x="3" y="6" width="18" height="12" rx="0.5" />,
  round: <rect x="3" y="6" width="18" height="12" rx="3.5" />,
  stadium: <rect x="2" y="7" width="20" height="10" rx="5" />,
  diamond: <path d="M12 3 21 12 12 21 3 12Z" />,
  hexagon: <path d="M6.5 6h11l4 6-4 6h-11l-4-6Z" />,
  circle: <circle cx="12" cy="12" r="8" />,
  cylinder: (
    <>
      <ellipse cx="12" cy="6.5" rx="7" ry="2.5" />
      <path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" />
    </>
  ),
  subroutine: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="0.5" />
      <path d="M6 6v12M18 6v12" />
    </>
  ),
};

function ShapeSvg({ shape, size }: { readonly shape: ShapeIconId; readonly size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true">
      {SHAPES[shape]}
    </svg>
  );
}

/** Visimer 메뉴(React 밖)에 넣을 그림 */
export function shapeIconSvg(shape: ShapeIconId, size: number): string {
  return renderToStaticMarkup(<ShapeSvg shape={shape} size={size} />);
}

/** 도구 막대 버튼 아이콘. lucide 아이콘과 같은 자리에 쓴다 */
export function shapeIcon(shape: ShapeIconId) {
  return function ShapeIcon({ size = 17 }: { readonly size?: number }) {
    return <ShapeSvg shape={shape} size={size} />;
  };
}
