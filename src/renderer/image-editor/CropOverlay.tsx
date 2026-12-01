import { useRef, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import type { SceneRect } from "@shared/scene/index.js";

/** 엔진 화면 변환: 화면 = (장면 + scroll) × zoom */
export interface StageView {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly zoom: number;
}

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "move";

const CORNERS: readonly Handle[] = ["nw", "ne", "se", "sw"];
const EDGES: readonly Handle[] = ["n", "e", "s", "w"];
/** 자르기 범위의 가장 작은 크기(장면 px) */
const MIN_SIZE = 8;

interface CropOverlayProps {
  /** 지금 자르기 범위 */
  readonly rect: SceneRect;
  /** 자를 수 있는 범위(자르기 전 캔버스) */
  readonly bounds: SceneRect;
  readonly view: StageView;
  readonly onChange: (rect: SceneRect) => void;
  /** 틀 바깥을 누르면 적용한다 */
  readonly onApply: () => void;
  /** 휠은 엔진(확대·이동)에 넘긴다 */
  readonly onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** 손잡이를 끈 만큼 범위를 바꾼다. 자를 수 있는 범위 밖으로 나가지 않고, 가장 작은 크기보다 작아지지 않는다 */
function resize(start: SceneRect, handle: Handle, dx: number, dy: number, bounds: SceneRect): SceneRect {
  const right0 = bounds.x + bounds.w;
  const bottom0 = bounds.y + bounds.h;
  if (handle === "move") {
    return { ...start, x: clamp(start.x + dx, bounds.x, right0 - start.w), y: clamp(start.y + dy, bounds.y, bottom0 - start.h) };
  }
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (handle.includes("w")) left = clamp(left + dx, bounds.x, right - MIN_SIZE);
  if (handle.includes("e")) right = clamp(right + dx, left + MIN_SIZE, right0);
  if (handle.includes("n")) top = clamp(top + dy, bounds.y, bottom - MIN_SIZE);
  if (handle.includes("s")) bottom = clamp(bottom + dy, top + MIN_SIZE, bottom0);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * 자르기 화면(설계서 5.2). 틀 밖은 어둡게 덮고, 모서리에 액자 모서리 손잡이, 변 가운데에 막대 손잡이를 둔다.
 * 틀 안을 끌면 옮기고, 틀 바깥을 누르면 적용한다.
 */
export function CropOverlay({ rect, bounds, view, onChange, onApply, onWheel }: CropOverlayProps) {
  const dragging = useRef(false);
  const frame = {
    left: (rect.x + view.scrollX) * view.zoom,
    top: (rect.y + view.scrollY) * view.zoom,
    width: rect.w * view.zoom,
    height: rect.h * view.zoom,
  };

  const startDrag = (handle: Handle) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = rect;
    const startX = event.clientX;
    const startY = event.clientY;
    dragging.current = true;
    const onMove = (move: PointerEvent): void => {
      const next = resize(start, handle, (move.clientX - startX) / view.zoom, (move.clientY - startY) / view.zoom, bounds);
      onChange({ x: Math.round(next.x), y: Math.round(next.y), w: Math.round(next.w), h: Math.round(next.h) });
    };
    const onUp = (): void => {
      dragging.current = false;
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className="image-crop-layer"
      onPointerDown={(event) => {
        if (event.button === 0 && !dragging.current) onApply();
      }}
      onWheel={onWheel}
    >
      <div className="image-crop-frame" style={frame} data-crop-handle="move" onPointerDown={startDrag("move")}>
        <span className="image-crop-grid" aria-hidden />
        {CORNERS.map((handle) => (
          <span key={handle} className={`image-crop-corner ${handle}`} data-crop-handle={handle} onPointerDown={startDrag(handle)} />
        ))}
        {EDGES.map((handle) => (
          <span key={handle} className={`image-crop-edge ${handle}`} data-crop-handle={handle} onPointerDown={startDrag(handle)} />
        ))}
      </div>
    </div>
  );
}
