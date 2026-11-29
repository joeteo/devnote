import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { visibleArea, type Point, type Scene, type Shape } from "@shared/scene/index.js";
import { boundsOf, constrain, handlesOf, resize, shapeAt, shapeFromDrag, translate, type Handle } from "./geometry.js";
import { drawScene } from "./render-scene.js";
import type { ToolId, ToolSettings } from "./tools.js";

type Drag =
  | { readonly kind: "draw"; readonly points: readonly Point[] }
  | { readonly kind: "move"; readonly index: number; readonly origin: Point; readonly start: Shape; readonly current: Point }
  | { readonly kind: "resize"; readonly index: number; readonly handle: Handle; readonly start: Shape; readonly current: Point };

interface SceneCanvasProps {
  readonly image: ImageBitmap;
  readonly scene: Scene;
  readonly tool: ToolId;
  readonly settings: ToolSettings;
  readonly selected: number | null;
  readonly onSelect: (index: number | null) => void;
  /** 끌기가 끝나 장면이 바뀌었다. select 는 그 뒤 고를 도형. */
  readonly onCommit: (next: Scene, select: number | null) => void;
}

/** 화면에서 이 정도 안쪽이면 잡힌다(px). */
const GRAB_PX = 6;
const HANDLE_PX = 9;
const STAGE_PADDING = 40;

/** 캔버스와 그 위 SVG 층. 캔버스는 장면을 그리고, SVG 층은 마우스 입력과 고른 표시의 테두리·손잡이를 맡는다. */
export function SceneCanvas({ image, scene, tool, settings, selected, onSelect, onCommit }: SceneCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const shiftRef = useRef(false);

  const area = visibleArea(scene);
  const fit = stage.width === 0 ? 1 : Math.min(1, (stage.width - STAGE_PADDING * 2) / area.w, (stage.height - STAGE_PADDING * 2) / area.h);
  const viewScale = Math.max(0.05, fit);

  useLayoutEffect(() => {
    const element = stageRef.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** 끌고 있는 동안 보일 장면. 확정 전이라 기록에는 없다. */
  const shown = draftScene(scene, drag, tool, settings, shiftRef.current);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || stage.width === 0) return;
    const frame = requestAnimationFrame(() => drawScene(canvas, image, shown, { scale: viewScale * window.devicePixelRatio }));
    return () => cancelAnimationFrame(frame);
  }, [image, shown, viewScale, stage.width]);

  const toImage = (event: { clientX: number; clientY: number }): Point => {
    const matrix = overlayRef.current?.getScreenCTM()?.inverse();
    if (matrix === undefined) return [0, 0];
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return [point.x, point.y];
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    shiftRef.current = event.shiftKey;
    const point = toImage(event);
    const tolerance = GRAB_PX / viewScale;
    const current = selected === null ? undefined : scene.shapes[selected];
    if (tool === "select") {
      const handle = current === undefined ? undefined : handlesOf(current).find(({ point: at }) => Math.hypot(at[0] - point[0], at[1] - point[1]) <= HANDLE_PX / viewScale);
      if (current !== undefined && selected !== null && handle !== undefined) {
        setDrag({ kind: "resize", index: selected, handle: handle.handle, start: current, current: point });
        return;
      }
      const index = shapeAt(scene.shapes, point, tolerance);
      onSelect(index);
      const shape = index === null ? undefined : scene.shapes[index];
      if (index !== null && shape !== undefined) setDrag({ kind: "move", index, origin: point, start: shape, current: point });
      return;
    }
    onSelect(null);
    setDrag({ kind: "draw", points: [point] });
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>): void => {
    if (drag === null) return;
    shiftRef.current = event.shiftKey;
    const point = toImage(event);
    if (drag.kind === "draw") {
      const last = drag.points[drag.points.length - 1];
      if (tool === "pen") {
        if (last === undefined || Math.hypot(point[0] - last[0], point[1] - last[1]) >= 1.5 / viewScale) setDrag({ kind: "draw", points: [...drag.points, point] });
      } else {
        setDrag({ kind: "draw", points: [drag.points[0] ?? point, point] });
      }
      return;
    }
    setDrag({ ...drag, current: point });
  };

  const onPointerUp = (): void => {
    if (drag === null) return;
    const finished = draftScene(scene, drag, tool, settings, shiftRef.current);
    setDrag(null);
    if (finished === scene) return;
    onCommit(finished, drag.kind === "draw" ? finished.shapes.length - 1 : drag.index);
  };

  const selectedShape = selected === null || drag?.kind === "draw" ? undefined : shown.shapes[selected];
  const box = selectedShape === undefined ? null : boundsOf(selectedShape);
  const handleSize = HANDLE_PX / viewScale;

  return (
    <div className="image-stage" ref={stageRef}>
      <div className="image-stage-frame" style={{ width: area.w * viewScale, height: area.h * viewScale }}>
        <canvas ref={canvasRef} style={{ width: area.w * viewScale, height: area.h * viewScale }} />
        <svg
          ref={overlayRef}
          className={`image-overlay tool-${tool}`}
          viewBox={`${area.x} ${area.y} ${area.w} ${area.h}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(null)}
        >
          {box !== null && selectedShape !== undefined && (
            <g className="image-selection">
              <rect x={box.x} y={box.y} width={box.w} height={box.h} vectorEffect="non-scaling-stroke" />
              {handlesOf(selectedShape).map(({ point }, index) => (
                <rect
                  key={index}
                  className="image-handle"
                  x={point[0] - handleSize / 2}
                  y={point[1] - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

/** 끌기를 반영한 장면. */
function draftScene(scene: Scene, drag: Drag | null, tool: ToolId, settings: ToolSettings, shift: boolean): Scene {
  if (drag === null) return scene;
  if (drag.kind === "draw") {
    const [start, end] = [drag.points[0], drag.points[drag.points.length - 1]];
    const points = tool !== "pen" && shift && start !== undefined && end !== undefined ? [start, constrain(tool, start, end)] : drag.points;
    const shape = shapeFromDrag(tool, points, settings, scene);
    return shape === null ? scene : { ...scene, shapes: [...scene.shapes, shape] };
  }
  const at = drag.current;
  const next =
    drag.kind === "move"
      ? translate(drag.start, at[0] - drag.origin[0], at[1] - drag.origin[1])
      : resize(drag.start, drag.handle, at);
  if (next === drag.start) return scene;
  return { ...scene, shapes: scene.shapes.map((shape, index) => (index === drag.index ? next : shape)) };
}
