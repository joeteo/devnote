import { useState, type PointerEvent } from "react";
import type { Point, SceneRect } from "@shared/scene/index.js";

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "move";

const MIN_SIZE = 8;
const HANDLE_PX = 10;

/** 손잡이 자리. 네 모서리와 네 변 가운데. */
function handlePoints(rect: SceneRect): readonly [Edge, Point][] {
  const { x, y, w, h } = rect;
  return [
    ["nw", [x, y]], ["n", [x + w / 2, y]], ["ne", [x + w, y]], ["e", [x + w, y + h / 2]],
    ["se", [x + w, y + h]], ["s", [x + w / 2, y + h]], ["sw", [x, y + h]], ["w", [x, y + h / 2]],
  ];
}

const CURSORS: Record<Edge, string> = { n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", ne: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", se: "nwse-resize", move: "move" };

function adjust(start: SceneRect, edge: Edge, dx: number, dy: number, base: { w: number; h: number }): SceneRect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (edge === "move") {
    const x = Math.max(0, Math.min(base.w - start.w, start.x + dx));
    const y = Math.max(0, Math.min(base.h - start.h, start.y + dy));
    return { x: Math.round(x), y: Math.round(y), w: start.w, h: start.h };
  }
  if (edge.includes("w")) left = Math.max(0, Math.min(right - MIN_SIZE, left + dx));
  if (edge.includes("e")) right = Math.min(base.w, Math.max(left + MIN_SIZE, right + dx));
  if (edge.includes("n")) top = Math.max(0, Math.min(bottom - MIN_SIZE, top + dy));
  if (edge.includes("s")) bottom = Math.min(base.h, Math.max(top + MIN_SIZE, bottom + dy));
  return { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) };
}

/**
 * 자르기 범위. 원본 전체를 보이고 범위 밖을 어둡게 덮는다. 가장자리·모서리를 끌어 줄이고, 안쪽을 끌어 옮긴다.
 * 좌표는 원본 기준이다. 상위 SVG 의 viewBox 가 원본 전체다.
 */
export function CropOverlay({
  rect,
  base,
  viewScale,
  toImage,
  onChange,
}: {
  readonly rect: SceneRect;
  readonly base: { readonly w: number; readonly h: number };
  readonly viewScale: number;
  readonly toImage: (event: { clientX: number; clientY: number }) => Point;
  readonly onChange: (rect: SceneRect) => void;
}) {
  const [drag, setDrag] = useState<{ edge: Edge; origin: Point; start: SceneRect } | null>(null);
  const handle = HANDLE_PX / viewScale;

  const begin = (edge: Edge) => (event: PointerEvent<SVGElement>): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ edge, origin: toImage(event), start: rect });
  };

  const onMove = (event: PointerEvent<SVGGElement>): void => {
    if (drag === null) return;
    const [x, y] = toImage(event);
    onChange(adjust(drag.start, drag.edge, x - drag.origin[0], y - drag.origin[1], base));
  };

  return (
    <g className="image-crop" onPointerMove={onMove} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      <path
        className="image-crop-shade"
        fillRule="evenodd"
        d={`M0 0H${base.w}V${base.h}H0Z M${rect.x} ${rect.y}V${rect.y + rect.h}H${rect.x + rect.w}V${rect.y}Z`}
      />
      <rect className="image-crop-frame" x={rect.x} y={rect.y} width={rect.w} height={rect.h} vectorEffect="non-scaling-stroke" onPointerDown={begin("move")} />
      {handlePoints(rect).map(([edge, [x, y]]) => (
        <rect
          key={edge}
          className="image-crop-handle"
          x={x - handle / 2}
          y={y - handle / 2}
          width={handle}
          height={handle}
          vectorEffect="non-scaling-stroke"
          style={{ cursor: CURSORS[edge] }}
          data-edge={edge}
          onPointerDown={begin(edge)}
        />
      ))}
    </g>
  );
}
