import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { StageView } from "./CropOverlay.js";
import { curveHandles, elbowHandles, sitesOf, type ShapeSite } from "./connectors.js";
import { moveConnectorEnd, moveCurvePoint, moveElbowSegment, siteAt, type Api } from "./engine.js";
import { imageEditorText } from "./messages/index.js";

type ScenePoint = [number, number];

/** 이만큼(화면 픽셀) 움직여야 끌기로 본다 */
const CLICK_SLOP = 3;

/** 조절점 위의 두 번 누르기를 그 자리 선에 넘긴다. 엔진이 선 글자 넣기를 연다 */
function forwardDoubleClick(event: ReactMouseEvent<HTMLDivElement>): void {
  const canvas = event.currentTarget.parentElement?.querySelector("canvas.interactive");
  canvas?.dispatchEvent(new MouseEvent("dblclick", { clientX: event.clientX, clientY: event.clientY, bubbles: true, cancelable: true }));
}

/** 누른 손잡이를 끄는 동안 move 를, 놓을 때 done 을 부른다(장면 좌표) */
function dragHandle(api: Api, event: ReactPointerEvent<HTMLDivElement>, move: (at: ScenePoint) => void, done: (at: ScenePoint) => void): void {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const at = (pointer: PointerEvent): ScenePoint => {
    const point = viewportCoordsToSceneCoords({ clientX: pointer.clientX, clientY: pointer.clientY }, api.getAppState());
    return [point.x, point.y];
  };
  // 누르기만 하고 놓으면(두 번 누르기의 한 번) 아무것도 바꾸지 않는다
  const origin = { x: event.clientX, y: event.clientY };
  let moved = false;
  const onMove = (pointer: PointerEvent): void => {
    if (!moved && Math.hypot(pointer.clientX - origin.x, pointer.clientY - origin.y) < CLICK_SLOP) return;
    moved = true;
    move(at(pointer));
  };
  const onUp = (pointer: PointerEvent): void => {
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", onUp);
    if (moved) done(at(pointer));
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", onUp);
}

/** 장면 좌표 → 무대 안 자리 */
const placeOf = (view: StageView, [x, y]: readonly [number, number]) => ({ left: (x + view.scrollX) * view.zoom, top: (y + view.scrollY) * view.zoom });

/** 선 끝이 붙을 도형의 연결점(PPT 처럼 회색 점). 붙을 자리는 파랗게 보인다(연결점 사이면 그 자리에 하나 더) */
export function ConnectionSites({ site, view }: { readonly site: ShapeSite; readonly view: StageView }) {
  return (
    <>
      {sitesOf(site.element).map((candidate) => (
        <div key={`${candidate.side}-${candidate.spot}`} className="image-connection-site" data-active={site.snapped && candidate.side === site.side && Math.abs(candidate.spot - site.spot) < 0.001} aria-hidden style={placeOf(view, candidate.at)} />
      ))}
      {!site.snapped && <div className="image-connection-site" data-active aria-hidden style={placeOf(view, site.at)} />}
    </>
  );
}

/**
 * 고른 연결선의 손잡이(설계서 5.7, PPT 연결선처럼). 엔진의 점 손잡이 대신 보인다.
 * 양 끝 손잡이를 끌어 놓으면 그 자리의 연결점에 붙는다. 곡선은 노란 조절점을 끌어 휘고, 꺾인 선은 가운데 마디의 노란 점을 끌어
 * 그 마디를 통째로 옮긴다(세로 마디는 좌우, 가로 마디는 위아래). onSite 는 끝을 끄는 동안 붙을 연결점을 알린다
 */
export function ConnectorHandles({ api, element, view, onSite }: { readonly api: Api; readonly element: ExcalidrawElement; readonly view: StageView; readonly onSite: (site: ShapeSite | null) => void }) {
  const text = imageEditorText();
  const handles = curveHandles(element);
  const segments = elbowHandles(element);
  const points = (element as ExcalidrawElement & { points: readonly (readonly [number, number])[] }).points;
  const ends = [points[0], points.at(-1)].map((point) => (point === undefined ? null : ([element.x + point[0], element.y + point[1]] as const)));
  const place = (point: readonly [number, number]) => placeOf(view, point);
  return (
    <>
      {ends.map((point, end) =>
        point === null ? null : (
          <div
            key={`end-${end}`}
            className="image-curve-end"
            aria-hidden
            style={place(point)}
            onPointerDown={(event) =>
              dragHandle(
                api,
                event,
                (at) => {
                  moveConnectorEnd(api, element.id, end === 0 ? 0 : 1, at, false);
                  onSite(siteAt(api, at, element.id));
                },
                (at) => {
                  onSite(null);
                  moveConnectorEnd(api, element.id, end === 0 ? 0 : 1, at, true);
                },
              )
            }
          />
        ),
      )}
      {handles.map((point, index) => (
        <div
          key={index}
          className="image-curve-handle"
          role="slider"
          aria-label={text.curveHandle}
          aria-valuenow={index}
          style={place(point)}
          onDoubleClick={forwardDoubleClick}
          onPointerDown={(event) =>
            dragHandle(
              api,
              event,
              (at) => moveCurvePoint(api, element.id, index, at, false),
              (at) => moveCurvePoint(api, element.id, index, at, true),
            )
          }
        />
      ))}
      {segments.map((segment) => (
        <div
          key={`segment-${segment.index}`}
          className="image-curve-handle"
          data-axis={segment.axis === 0 ? "x" : "y"}
          role="slider"
          aria-label={text.elbowHandle}
          aria-valuenow={segment.index}
          style={place(segment.at)}
          onDoubleClick={forwardDoubleClick}
          onPointerDown={(event) =>
            dragHandle(
              api,
              event,
              (at) => moveElbowSegment(api, element.id, segment.index, at, false),
              (at) => moveElbowSegment(api, element.id, segment.index, at, true),
            )
          }
        />
      ))}
    </>
  );
}
