import { Maximize, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { compositeUrl } from "./asset-versions.js";
import type { FigureTarget } from "./ImageHoverActions.js";
import { editorText } from "./messages/index.js";
import { ViewerOverlay } from "./ViewerOverlay.js";

/** 확대 상한(원본 크기 대비) */
const MAX_SCALE = 8;
/** 휠 한 칸(deltaY 100)의 배율. 터치패드처럼 잘게 오는 휠은 그만큼 조금씩 바뀐다 */
const WHEEL_STEP = 1.15;
/** 확대·축소 단추와 Ctrl+= · Ctrl+- 한 번의 배율 */
const BUTTON_STEP = 1.25;
/** 이보다 덜 움직이고 떼면 클릭이다 */
const DRAG_SLOP = 3;

/** 확대한 상태. 이미지 왼쪽 위의 자리(확대 보기 기준 px)와 원본 대비 배율. null 이면 창에 맞춘다 */
interface ZoomView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/**
 * 확대 뷰(설계서 5.6). 창에 맞춰 보이고, 휠로 포인터 자리를 중심으로 확대·축소하며, 확대한 동안 끌어서 옮긴다.
 * 움직이지 않고 누르면 맞춤 ↔ 원본 크기를 오가고(원본이 더 클 때), 오른쪽 아래 배율 막대와 Ctrl+0 · Ctrl+= · Ctrl+- 로도 바꾼다.
 */
export function ImageViewer({
  target,
  onClose,
  onEdit,
}: {
  readonly target: FigureTarget;
  readonly onClose: () => void;
  readonly onEdit: (pos: number) => void;
}) {
  const [view, setView] = useState<ZoomView | null>(null);
  const [larger, setLarger] = useState(false);
  /** 맞춤 상태의 배율(원본 대비). 배율 막대에 보인다 */
  const [fitted, setFitted] = useState(1);
  const [panning, setPanning] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const viewRef = useRef<ZoomView | null>(null);
  viewRef.current = view;

  /** 맞춤 크기로 줄어들었는지. 줄어든 경우에만 누르기로 원본 크기를 본다 */
  const measure = (): void => {
    const image = imageRef.current;
    if (image === null || viewRef.current !== null || image.naturalWidth === 0) return;
    setLarger(image.naturalWidth > image.clientWidth || image.naturalHeight > image.clientHeight);
    setFitted(image.clientWidth / image.naturalWidth);
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;

  /** 지금 보이는 배율과 자리(확대 보기 기준). 맞춤 상태면 레이아웃이 정한 자리를 읽는다 */
  const currentView = useCallback((): ZoomView | null => {
    const image = imageRef.current;
    const stage = image?.closest(".viewer-overlay")?.getBoundingClientRect();
    if (image === null || stage === undefined || image.naturalWidth === 0) return null;
    if (viewRef.current !== null) return viewRef.current;
    const rect = image.getBoundingClientRect();
    return { scale: rect.width / image.naturalWidth, x: rect.left - stage.left, y: rect.top - stage.top };
  }, []);

  /** 맞춤 배율. 원본보다 키우지 않으므로 1 이하다 */
  const fitScale = useCallback((): number => {
    const image = imageRef.current;
    if (image === null || image.naturalWidth === 0) return 1;
    if (viewRef.current === null) return image.getBoundingClientRect().width / image.naturalWidth;
    const stage = image.closest(".viewer-overlay")?.getBoundingClientRect();
    if (stage === undefined) return 1;
    // .viewer-stage 의 여백·캡션 자리와 같게 잰다(editor.css)
    return Math.min(1, (stage.width - 96) / image.naturalWidth, (stage.height - 120) / image.naturalHeight);
  }, []);

  /** (px, py)(확대 보기 기준)를 제자리에 둔 채 배율을 바꾼다. 맞춤 배율 이하면 맞춤으로 돌아간다 */
  const zoomAt = useCallback(
    (nextScale: number, px: number, py: number): void => {
      const now = currentView();
      if (now === null) return;
      const fit = fitScale();
      const scale = Math.min(MAX_SCALE, nextScale);
      if (scale <= fit + 1e-6) {
        setView(null);
        return;
      }
      const ratio = scale / now.scale;
      setView({ scale, x: px - (px - now.x) * ratio, y: py - (py - now.y) * ratio });
    },
    [currentView, fitScale],
  );

  /** 확대 보기 가운데를 중심으로 factor 배 한다(배율 막대·단축키) */
  const zoomCenter = useCallback(
    (factor: number): void => {
      const stage = imageRef.current?.closest(".viewer-overlay")?.getBoundingClientRect();
      const now = currentView();
      if (stage !== undefined && now !== null) zoomAt(now.scale * factor, stage.width / 2, stage.height / 2);
    },
    [currentView, zoomAt],
  );

  useEffect(() => {
    // 뒤의 본문은 스크롤하지 않으므로 휠은 늘 확대·축소다(터치패드 두 손가락 벌리기는 Ctrl+휠로 온다)
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const stage = imageRef.current?.closest(".viewer-overlay")?.getBoundingClientRect();
      const now = currentView();
      if (stage === undefined || now === null) return;
      zoomAt(now.scale * WHEEL_STEP ** (-event.deltaY / 100), event.clientX - stage.left, event.clientY - stage.top);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      const factor = event.key === "=" || event.key === "+" ? BUTTON_STEP : event.key === "-" ? 1 / BUTTON_STEP : null;
      if (event.key !== "0" && factor === null) return;
      event.preventDefault();
      if (factor === null) setView(null);
      else zoomCenter(factor);
    };
    const onResize = (): void => measureRef.current();
    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [currentView, zoomAt, zoomCenter]);

  // 맞춤으로 돌아오면 그 크기를 다시 잰다
  useEffect(() => {
    if (view === null) measureRef.current();
  }, [view]);

  /** 누르면 끌기인지 클릭인지 뗄 때 가린다. 끌었으면 이어지는 클릭(확대 보기 닫기 포함)을 먹는다 */
  const onPointerDown = (event: ReactPointerEvent<HTMLImageElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    const from = viewRef.current;
    let dragged = false;
    const move = (moveEvent: PointerEvent): void => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (!dragged && Math.hypot(dx, dy) < DRAG_SLOP) return;
      dragged = true;
      if (from === null) return;
      setPanning(true);
      setView({ scale: from.scale, x: from.x + dx, y: from.y + dy });
    };
    const up = (upEvent: PointerEvent): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      setPanning(false);
      const swallow = (clickEvent: MouseEvent): void => clickEvent.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      if (dragged) return;
      const stage = imageRef.current?.closest(".viewer-overlay")?.getBoundingClientRect();
      if (viewRef.current !== null) setView(null);
      else if (larger && stage !== undefined) zoomAt(1, upEvent.clientX - stage.left, upEvent.clientY - stage.top);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  };

  const image = imageRef.current;
  const zoomedStyle =
    view === null || image === null
      ? undefined
      : { left: view.x, top: view.y, width: image.naturalWidth * view.scale, height: image.naturalHeight * view.scale };
  const imageClass = view !== null ? (panning ? "panning" : "pannable") : larger ? "zoomable" : undefined;
  const text = editorText();

  return (
    <ViewerOverlay onClose={onClose} onEdit={() => onEdit(target.pos)}>
      <div className={view === null ? "viewer-stage" : "viewer-stage zoomed"}>
        <img
          ref={imageRef}
          src={compositeUrl(target.imageId)}
          alt={target.caption}
          className={imageClass}
          style={zoomedStyle}
          draggable={false}
          onLoad={measure}
          onPointerDown={onPointerDown}
          onClick={(event) => event.stopPropagation()}
        />
        {target.caption !== "" && view === null && <p className="viewer-caption">{target.caption}</p>}
      </div>
      <div className="viewer-zoom" role="group" aria-label={text.zoom} onClick={(event) => event.stopPropagation()}>
        <button type="button" title={text.zoomToFit(shortcutLabel("Ctrl+0"))} aria-label={text.zoomToFitLabel} onClick={() => setView(null)}>
          <Maximize size={13} aria-hidden />
        </button>
        <button type="button" title={text.zoomOut(shortcutLabel("Ctrl+-"))} aria-label={text.zoomOutLabel} onClick={() => zoomCenter(1 / BUTTON_STEP)}>
          <Minus size={13} aria-hidden />
        </button>
        <span>{Math.round((view?.scale ?? fitted) * 100)}%</span>
        <button type="button" title={text.zoomIn(shortcutLabel("Ctrl+="))} aria-label={text.zoomInLabel} onClick={() => zoomCenter(BUTTON_STEP)}>
          <Plus size={13} aria-hidden />
        </button>
      </div>
    </ViewerOverlay>
  );
}
