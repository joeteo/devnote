import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { visibleArea, type Point, type Scene, type SceneRect, type Shape, type TextShape } from "@shared/scene/index.js";
import { boundsOf, constrain, handlesOf, resize, shapeAt, shapeFromDrag, translate, type Handle } from "./geometry.js";
import { drawScene } from "./render-scene.js";
import { CropOverlay } from "./CropOverlay.js";
import { TextInput } from "./TextInput.js";
import { levelValue, textStyle, type ToolId, type ToolSettings } from "./tools.js";

/** 쓰고 있는 글자. index 가 null 이면 새 글자다. */
export interface TextEdit {
  readonly index: number | null;
  readonly shape: TextShape;
}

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
  readonly textEdit: TextEdit | null;
  readonly onTextEdit: (edit: TextEdit | null) => void;
  /** 쓰던 글자를 확정한다. 비어 있으면 지운다. 어느 글자였는지 함께 넘긴다 — 그사이 새 글자를 시작했을 수 있다. */
  readonly onTextCommit: (edit: TextEdit, text: string) => void;
  /** 자르는 중이면 정하고 있는 범위. 그동안은 원본 전체를 보인다. */
  readonly cropDraft: SceneRect | null;
  readonly onCropChange: (rect: SceneRect) => void;
}

/** 화면에서 이 정도 안쪽이면 잡힌다(px). */
const GRAB_PX = 6;
const HANDLE_PX = 9;
const STAGE_PADDING = 40;

/** 캔버스와 그 위 SVG 층. 캔버스는 장면을 그리고, SVG 층은 마우스 입력과 고른 표시의 테두리·손잡이를 맡는다. */
export function SceneCanvas({ image, scene, tool, settings, selected, onSelect, onCommit, textEdit, onTextEdit, onTextCommit, cropDraft, onCropChange }: SceneCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const shiftRef = useRef(false);

  const cropping = cropDraft !== null;
  const area = cropping ? { x: 0, y: 0, w: scene.base.w, h: scene.base.h } : visibleArea(scene);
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
  const drafted = draftScene(scene, drag, tool, settings, shiftRef.current);
  // 쓰고 있는 글자는 캔버스에 그리지 않는다. 그 자리에 입력 칸이 뜬다
  const shown = textEdit?.index == null ? drafted : { ...drafted, shapes: drafted.shapes.filter((_, index) => index !== textEdit.index) };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || stage.width === 0) return;
    const frame = requestAnimationFrame(() => drawScene(canvas, image, shown, { area, scale: viewScale * window.devicePixelRatio }));
    return () => cancelAnimationFrame(frame);
  }, [image, shown, viewScale, stage.width, area.x, area.y, area.w, area.h]);

  const toImage = (event: { clientX: number; clientY: number }): Point => {
    const matrix = overlayRef.current?.getScreenCTM()?.inverse();
    if (matrix === undefined) return [0, 0];
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return [point.x, point.y];
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0 || cropping) return;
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
    if (tool === "text") {
      // 누른 자리로 초점이 옮겨 가면 새 입력 칸이 바로 닫힌다. 막고, 쓰던 칸은 직접 놓아 확정한다
      event.preventDefault();
      if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
      const index = shapeAt(scene.shapes, point, tolerance);
      const hit = index === null ? undefined : scene.shapes[index];
      onSelect(null);
      if (index !== null && hit?.type === "text") onTextEdit({ index, shape: hit });
      else onTextEdit({ index: null, shape: { ...textStyle(settings, scene), x: point[0], y: point[1], text: "" } });
      return;
    }
    if (tool === "counter") {
      const value = Math.max(0, ...scene.shapes.map((shape) => (shape.type === "counter" ? shape.value : 0))) + 1;
      const counter: Shape = {
        type: "counter",
        cx: Math.round(point[0] * 10) / 10,
        cy: Math.round(point[1] * 10) / 10,
        value,
        fill: settings.color,
        textColor: settings.numberColor,
        size: levelValue("counterSize", settings.level, scene),
      };
      onCommit({ ...scene, shapes: [...scene.shapes, counter] }, scene.shapes.length);
      return;
    }
    onSelect(null);
    setDrag({ kind: "draw", points: [point] });
  };

  /** 선택 도구로 글자를 두 번 누르면 고친다. */
  const onDoubleClick = (event: MouseEvent<SVGSVGElement>): void => {
    if (tool !== "select") return;
    const index = shapeAt(scene.shapes, toImage(event), GRAB_PX / viewScale);
    const hit = index === null ? undefined : scene.shapes[index];
    if (index !== null && hit?.type === "text") {
      onSelect(null);
      onTextEdit({ index, shape: hit });
    }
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

  const selectedShape = selected === null || drag?.kind === "draw" || textEdit !== null ? undefined : shown.shapes[selected];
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
          onDoubleClick={onDoubleClick}
        >
          {cropDraft !== null && <CropOverlay rect={cropDraft} base={scene.base} viewScale={viewScale} toImage={toImage} onChange={onCropChange} />}
          {box !== null && selectedShape !== undefined && !cropping && (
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
        {textEdit !== null && (
          <TextInput key={textEdit.index ?? `new-${textEdit.shape.x}-${textEdit.shape.y}`} edit={textEdit} area={area} viewScale={viewScale} onCommit={(text) => onTextCommit(textEdit, text)} onCancel={() => onTextEdit(null)} />
        )}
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
