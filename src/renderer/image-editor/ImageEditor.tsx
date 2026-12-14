import { NOTE_WIDTH } from "@shared/render/note-width.js";
import { CaptureUpdateAction, Excalidraw, getCommonBounds, newElementWith, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import { Check, Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type WheelEvent as ReactWheelEvent } from "react";
import type { Scene, ScenePicture, SceneRect, SceneV2 } from "@shared/scene/index.js";
import { loadOriginal, loadPictures, renderComposite } from "./composite.js";
import { fittedSize, isPicture, pictureSpot, newPictures, type PictureMark, pictureElement, pictureFile, pictureFilesOf, pictureFromImageData, pictureImageData, pictureLimit, pictureRemoval, readPicture } from "./pictures.js";
import { DEFAULT_TOLERANCE, removeEdgeBackground } from "./background-removal.js";
import { bakeEffects, canvasDataUrl, effectRegions, effectsKey, roleOf } from "./effects.js";
import { pastScenes, rememberEdit } from "./edit-history.js";
import { focusEngine,
  activateTool,
  addCounter,
  addCurvePoint,
  relayoutConnectors,
  siteAt,
  removeCurvePoint,
  takesLabel,
  typeIntoLabel,
  applyStyle,
  createTextBox,
  finishNewElements,
  hitsSelection,
  selectElements,
  clearSelection,
  kindOf,
  liveElements,
  removeElements,
  textBoxFrame,
  isTextBoxPart,
  alignEditingText,
  removeEmptyTextBoxes,
  selectedElements,
  doubleClickAt,
  fitToStage,
  sendKey,
  sendModKey,
  setCounterNumber,
  startTextEdit,
  styleOf,
  textBoxAt,
  toolAppState,
  type Api,
  type PanelKind,
} from "./engine.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { counterGroupOf, nextCounterNumber } from "./counter-labels.js";
import { groupedIds, groupingOf, ungroupedIds } from "./grouping.js";
import { plannedCounterNext, startCounterPlan, withStamp, type CounterPlan } from "./counter-plan.js";
import { BASE_ID, CANVAS_ID, CROP_ID, PREVIOUS_BASE_ID, isEffectOverlay, isFrameElement, backgroundOf, canvasArea, canvasElement, cropElement, cropOf, frameElements, imageFile, insideImage, intersect, resultArea, sameRect, sceneElements, sceneFromElements } from "./excalidraw-scene.js";
import { QuitEditorDialog, type QuitEditorChoice } from "../ui/QuitEditorDialog.js";
import { engineLanguageCode } from "./engine-language.js";
import { drawingFontReady } from "../styles/fonts.js";
import { turnedPicture, type PictureTurn } from "./picture-turn.js";
import { imageEditorText } from "./messages/index.js";
import { CropOverlay, type StageView } from "./CropOverlay.js";
import { StylePanel } from "./StylePanel.js";
import { ConnectionSites, ConnectorHandles } from "./ConnectorHandles.js";
import type { Side } from "@shared/scene/marks.js";
import { type ShapeSite, connectorOf, curveHandles } from "./connectors.js";
import { ContextMenu, MENU_SEPARATOR, type ContextMenuEntry } from "../ui/ContextMenu.js";
import { placeBeside, reorder, stacked, type OrderMove } from "./z-order.js";
import { objectItems, type ObjectItem } from "./object-list.js";
import { effectOverlayElement, effectTargetKey, effectTargets, renderEffectOverlay, type EffectTarget } from "./picture-effects.js";
import { CANVAS_MAX } from "@shared/scene/index.js";

/** 우클릭이 조절점을 가리킨다고 볼 거리(화면 픽셀) */
const CURVE_HANDLE_REACH = 8;
/** 내용에 맞출 때 둘레 여백(원본 720px 기준) */
const CANVAS_MARGIN = 40;
/** Ctrl+클릭이 끌기가 되는 거리(화면 px) */
const TOGGLE_SLOP_PX = 4;
import { loadStyle, saveStyle, withRecentColor, type EditorStyle } from "./style.js";
import { imageScale } from "@shared/scene/mark-units.js";
import { ToolRail } from "./ToolRail.js";
import { PICTURE_KEY, SELECTS_DRAWN, toolByKey, type ToolId } from "./tools.js";
import "./image-editor.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

export interface ImageEditorProps {
  readonly imageId: string;
  readonly caption: string;
  readonly scene: Scene;
  /** 그림을 보이는 노트의 본문 폭(noteWidthOf). 표시 굵기·크기와 "노트에 보이는 크기" 기준 */
  readonly noteWidth: number;
  /** 바뀐 장면과 그 합성 결과(크기 포함)를 저장한다. 실패하면 던진다 */
  readonly onSave: (scene: SceneV2, composite: { readonly png: Uint8Array; readonly width: number; readonly height: number }, pictures: readonly ScenePicture[]) => Promise<void>;
  readonly onClose: () => void;
  readonly onError: (message: string, cause: unknown) => void;
}

interface Loaded {
  readonly image: ImageBitmap;
  readonly initialData: ExcalidrawInitialDataState;
  /** 처음 장면 위에 되돌리기 기록으로 차례로 쌓을 장면(앱을 켜 둔 동안의 지난 편집). 마지막이 지금 장면이다 */
  readonly replay: readonly Scene[];
}

/** 도구가 다룰 종류(고른 개체가 없을 때 패널이 보일 것) */
const TOOL_KIND: Partial<Record<ToolId, PanelKind>> = {
  rect: "shape",
  ellipse: "shape",
  diamond: "shape",
  arrow: "arrow",
  line: "line",
  pen: "pen",
  highlight: "highlight",
  text: "text",
  counter: "counter",
  mosaic: "mosaic",
  blur: "blur",
};

const STAGE_BACKGROUND = "#1b1c20";
/** 마우스로 그은 펜의 고정 필압. 0.5 면 엔진이 필압을 흉내 낸다 */
const MOUSE_PEN_PRESSURE = 0.5001;
/** 붙여 넣은 사본을 원본에서 비껴 놓는 거리(노트 기준 픽셀) */
const PASTE_OFFSET = 16;

/**
 * 이미지 편집 화면(설계서 5절). 앱 상단 바 아래를 덮는다. 저장 버튼은 없다 — 나갈 때 바뀐 것이 있으면 저장한다.
 * 캔버스는 Excalidraw 이고, 도구 막대·설정 패널·상단 바는 앱 것이다.
 */
/** 개체 목록·순서에 들지 않는 바탕(원본·캔버스·자르기 틀) */
const isObjectFloor = (element: ExcalidrawElement): boolean => isFrameElement(element) || element.id === BASE_ID;

export function ImageEditor({ imageId, caption, scene: initial, noteWidth, onSave, onClose, onError }: ImageEditorProps) {
  useRestoreFocus();
  const base = initial.base;
  const isCanvas = initial.version === 2 && initial.canvas === true;
  const scale = imageScale(base, noteWidth);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [tool, setTool] = useState<ToolId>("select");
  const [style, setStyle] = useState<EditorStyle>(loadStyle);
  const [selection, setSelection] = useState<{ readonly kind: PanelKind | null; readonly kinds: readonly PanelKind[]; readonly count: number }>({ kind: null, kinds: [], count: 0 });
  /** 하나만 고른 넣은 그림의 상태(패널의 그림 칸) */
  const [pictureState, setPictureState] = useState<{ readonly id: string; readonly cropping: boolean; readonly tolerance: number | null } | null>(null);
  /** 배경 지우기 모드: 그 그림, 들어올 때의 그림(취소하면 돌아간다), 그림을 누르면 할 일 */
  const overlayFiles = useRef(new Map<string, { readonly key: string; readonly fileId: string }>());
  const overlayTimer = useRef(0);
  const overlayPending = useRef("");
  const overlaySerial = useRef(0);
  const [objects, setObjects] = useState<readonly ObjectItem[]>([]);
  const objectsKey = useRef("");
  const [pickedIds, setPickedIds] = useState<ReadonlySet<string>>(new Set());
  const [removal, setRemoval] = useState<{ readonly id: string; readonly start: { readonly fileId: string; readonly customData: Record<string, unknown> | undefined } } | null>(null);
  const removalRef = useRef(removal);
  removalRef.current = removal;
  const pictureKey = useRef("");
  const [zoom, setZoom] = useState(1);
  /** 자르는 중이면 지금 틀과 자를 수 있는 범위 */
  const [cropMode, setCropMode] = useState<{ readonly rect: SceneRect; readonly bounds: SceneRect } | null>(null);
  const cropping = cropMode !== null;
  const cropModeRef = useRef(cropMode);
  cropModeRef.current = cropMode;
  /** 엔진 화면 변환(자르기 틀·결과 가림막 위치) */
  const [view, setView] = useState<StageView>({ scrollX: 0, scrollY: 0, zoom: 1 });
  /** 적용된 자르기 범위. 있으면 그 밖을 가린다 */
  const [appliedCrop, setAppliedCrop] = useState<SceneRect | null>(null);
  const [saving, setSaving] = useState(false);
  /** 창을 닫으려 할 때 바꾼 것이 있으면 묻는다. 답을 기다리는 동안 그 답을 받을 함수 */
  const [askClose, setAskClose] = useState<{ readonly changed: boolean; readonly answer: (choice: QuitEditorChoice) => void } | null>(null);
  const askingClose = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // 엔진 콜백이 늘 최신 값을 읽게 둔다
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const styleRef = useRef(style);
  styleRef.current = style;
  const initialJson = useRef<string | null>(null);
  /** 누르기 직전에 있던 요소. 떼었을 때 새로 생긴 것을 가린다 */
  const knownIds = useRef(new Set<string>());
  /** 바로 치기로 글쓰기를 여는 중에 친 글자. 열리지 않았으면 null */
  const labelTyping = useRef<string | null>(null);
  /** 글쓰기가 열리는 중에 Esc 를 눌렀다. 친 글자를 넣은 뒤 글쓰기를 마친다 */
  const labelEscape = useRef(false);
  /** 앱이 마무리 때 직접 넣은 요소(번호·글상자). 엔진이 그 누르기로 만든 요소를 셀 때 뺀다 */
  const appAddedIds = useRef(new Set<string>());
  const toolAtDown = useRef<ToolId>("select");
  /** 지금 도구로 방금 그린 개체. 패널에서 바꾼 설정이 여기에도 들어간다. 도구를 바꾸면 비운다 */
  const lastDrawn = useRef<{ readonly tool: ToolId; readonly ids: readonly string[] } | null>(null);
  const pointerOrigin = useRef<{ x: number; y: number } | null>(null);
  /** 그리는 도구로 고른 개체를 끄는 중(그동안만 선택 도구다) */
  const adjusting = useRef(false);
  const selectionKey = useRef("");
  /** 이미지 폴더에 이미 있는 넣은 그림 ID. 저장할 때 나머지(새 그림)만 쓴다 */
  const storedPictures = useRef<ReadonlySet<string>>(new Set());
  const pictureInput = useRef<HTMLInputElement | null>(null);
  const insertPicturesRef = useRef<(blobs: readonly Blob[], at: { readonly clientX: number; readonly clientY: number } | null) => Promise<void>>(async () => {});
  /** 같은 것을 이어 붙인 횟수(붙일 때마다 조금씩 더 비껴 놓는다) */
  const pasteRun = useRef<{ readonly key: string; count: number } | null>(null);
  /** 그림을 자르기 시작할 때의 그림. Esc 로 자르기를 취소하면 되돌린다 */
  const cropStart = useRef<ExcalidrawElement | null>(null);
  const wasEditingText = useRef(false);
  /** 지금 쓰고 있는 글상자. 글쓰기를 Esc 로 마치면 이 상자를 골라 둔다 */
  const editingBox = useRef<string | null>(null);
  const textEscape = useRef(false);
  /** 마지막으로 연 글쓰기 요청이 실제로 시작됐는가 */
  const textEditStarted = useRef(true);
  const bakedKey = useRef("");
  const bakeSerial = useRef(0);
  const bakeTimer = useRef<number | undefined>(undefined);
  /** 저장될 그림 크기(자르기·넓히기 반영). 오른쪽 아래 배율 옆에 보인다 */
  /** 글을 쓰는 글상자의 화면 위치(점선 틀). 쓰지 않으면 null */
  const [textFrame, setTextFrame] = useState<{ readonly left: number; readonly top: number; readonly width: number; readonly height: number } | null>(null);
  /** 번호: 사용자가 정한 다음 번호(정하지 않았으면 null — 남은 번호 중 가장 큰 것 + 1) */
  const [counterNext, setCounterNext] = useState<number | null>(null);
  const counterNextRef = useRef(counterNext);
  counterNextRef.current = counterNext;
  const counterPlan = useRef<CounterPlan | null>(null);
  const [autoCounterNext, setAutoCounterNext] = useState(1);
  const [resultSize, setResultSize] = useState(`${base.w} × ${base.h}`);
  /** 고른 곡선 하나(노란 조절점을 보인다) */
  const [handledLine, setHandledLine] = useState<ExcalidrawElement | null>(null);
  /** 선 끝이 붙을 도형과 연결점(그리거나 끝을 끄는 동안) */
  const [siteHover, setSiteHover] = useState<ShapeSite | null>(null);
  /** 곡선 우클릭 메뉴: 화면 자리, 장면 자리, 지울 수 있는 점 */
  /** 그림판 우클릭 메뉴: 곡선 점 항목(곡선을 눌렀을 때)과 앞뒤 순서 항목(고른 것이 있을 때) */
  const [stageMenu, setStageMenu] = useState<{ readonly x: number; readonly y: number; readonly curve: { readonly id: string; readonly at: readonly [number, number]; readonly remove: number | null } | null; readonly order: boolean; readonly grouping: { readonly canGroup: boolean; readonly canUngroup: boolean } } | null>(null);
  /** 캔버스 배경색. 저장·바탕 그리기가 같은 값을 읽도록 ref 에도 둔다 */
  const [background, setBackground] = useState(() => backgroundOf(initial));
  const backgroundRef = useRef(background);
  /** 도형·선 안 글자가 있는 개체를 골랐는가, 모서리를 고를 수 있는 도형인가(패널) */
  const [shapeTraits, setShapeTraits] = useState<{ readonly labeled: boolean; readonly roundable: boolean }>({ labeled: false, roundable: true });

  /** 바탕(원본·자르기 틀). 캔버스는 원본(흰 바탕)을 숨기고 아래에 까는 배경(CANVAS_ID)으로 칠한다 */
  const sceneFrame = useCallback(
    (crop: SceneRect | null, fileId: string): ExcalidrawElement[] => frameElements(base, crop, fileId).map((element) => (isCanvas && element.id === BASE_ID ? { ...element, opacity: 0 } : element)),
    [base, isCanvas],
  );

  // 원본을 읽고, 가리기를 구운 원본을 바탕으로 깐 첫 장면을 만든다
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        // 엔진이 글자 크기를 재기 전에 그림 속 글꼴(본문 글꼴)을 읽어 둔다
        const [image] = await Promise.all([loadOriginal(imageId), drawingFontReady()]);
        // 지난 편집이 있으면 가장 오래된 장면으로 열고, 나머지를 되돌리기 기록으로 쌓는다
        const history = pastScenes(imageId, initial);
        const first = history[0] ?? initial;
        const elements = sceneElements(first);
        const regions = effectRegions(elements as never);
        bakedKey.current = effectsKey(regions);
        const dataURL = await canvasDataUrl(bakeEffects(image, regions));
        if (cancelled) {
          image.close();
          return;
        }
        const pictures = await loadPictures(imageId, [...history, initial]);
        if (cancelled) {
          image.close();
          return;
        }
        storedPictures.current = new Set(Object.keys(pictures));
        const fileId = "base-0";
        const files: BinaryFiles = { ...pictures, [fileId]: imageFile(fileId, dataURL) };
        setLoaded({
          image,
          initialData: {
            // 캔버스는 원본(흰 바탕)을 숨기고 아래에 까는 배경(CANVAS_ID)으로 칠한다
            elements: [...sceneFrame(first.crop, fileId), ...elements],
            files,
            appState: { viewBackgroundColor: STAGE_BACKGROUND, ...toolAppState("select", styleRef.current, scale) } as AppState,
          },
          replay: history.length === 0 ? [] : [...history.slice(1), initial],
        });
      } catch (cause) {
        onError(imageEditorText().openFailed, cause);
        onClose();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageId, initial, base, scale, onError, onClose, sceneFrame]);

  useEffect(() => saveStyle(style), [style]);

  /**
   * 표시가 사진 밖으로 나가면 결과 그림과 같은 범위에 흰 바탕을 깐다(설계서 5.5). 범위가 그대로면 건드리지 않는다.
   * 되돌리기 기록에는 남기지 않는다 — 표시를 되돌리면 다시 맞춰진다. 지금 캔버스 범위를 돌려준다
   */
  const syncCanvas = useCallback((): SceneRect | null => {
    if (api === null) return null;
    const all = api.getSceneElementsIncludingDeleted();
    if (!all.some((element) => element.id === BASE_ID)) return null;
    const crop = cropOf(all);
    const mode = cropModeRef.current;
    // 흰 바탕은 보이는 범위에 깐다: 자르는 중이면 자를 수 있는 범위 전체, 아니면 결과 범위
    const area = mode !== null ? mode.bounds : resultArea(base, all, crop);
    // 캔버스는 늘 배경을 깐다(배경색)
    const expanded = isCanvas || !insideImage(base, area);
    // 되돌리기·장면 바꾸기가 바탕을 지울 수 있으니, 기억한 범위가 아니라 장면에 실제로 있는 바탕과 비교한다
    const present = all.find((element) => element.id === CANVAS_ID && !element.isDeleted);
    const presentRect = present === undefined ? null : { x: present.x, y: present.y, w: present.width, h: present.height };
    const settled = expanded ? presentRect !== null && sameRect(presentRect, area) && present?.backgroundColor === backgroundRef.current : present === undefined;
    if (!settled) {
      const rest = all.filter((element) => element.id !== CANVAS_ID);
      api.updateScene({ elements: expanded ? [canvasElement(area, backgroundRef.current), ...rest] : rest, captureUpdate: CaptureUpdateAction.NEVER });
    }
    const result = mode !== null ? mode.rect : area;
    setResultSize(`${Math.round(result.w)} × ${Math.round(result.h)}`);
    setAppliedCrop((current) => (crop === null ? null : current !== null && sameRect(current, crop) ? current : crop));
    return area;
  }, [api, base]);

  // 자르기를 켜고 끄면 흰 바탕 범위가 바뀐다
  useEffect(() => {
    syncCanvas();
  }, [cropMode, syncCanvas]);

  /** 마지막으로 화면에 맞춘 보기. 그 뒤 확대·이동하지 않았으면 창 크기가 바뀔 때 다시 맞춘다(PPT 의 창에 맞춤) */
  const fittedView = useRef<{ readonly asNote: boolean; readonly zoom: number; readonly scrollX: number; readonly scrollY: number } | null>(null);

  /** 결과 그림 전체(넓힌 캔버스 포함)를 화면에 맞춘다. asNote 면 노트에 보이는 크기보다 키우지 않는다 */
  const fitCanvas = useCallback(
    (asNote = false): void => {
      const area = syncCanvas();
      if (api === null || area === null) return;
      fitToStage(api, { x: area.x, y: area.y, width: area.w, height: area.h }, asNote ? Math.min(1, noteWidth / area.w) : 1);
      const view = api.getAppState();
      fittedView.current = { asNote, zoom: view.zoom.value, scrollX: view.scrollX, scrollY: view.scrollY };
    },
    [api, syncCanvas, noteWidth],
  );

  // 창 크기가 바뀌면(다른 모니터로 옮기기 등): 맞춘 그대로면 다시 맞추고, 확대·이동한 뒤면 보던 가운데를 그대로 둔다
  useEffect(() => {
    const host = hostRef.current;
    if (api === null || host === null) return;
    let last = { width: api.getAppState().width, height: api.getAppState().height };
    let frame = 0;
    const settle = (tries: number): void => {
      const view = api.getAppState();
      const rect = host.getBoundingClientRect();
      // 엔진이 새 크기를 받을 때까지 몇 프레임 기다린다
      if (tries > 0 && (Math.abs(view.width - rect.width) > 1 || Math.abs(view.height - rect.height) > 1)) {
        frame = requestAnimationFrame(() => settle(tries - 1));
        return;
      }
      if (view.width === last.width && view.height === last.height) return;
      const fitted = fittedView.current;
      const untouched = fitted !== null && Math.abs(view.zoom.value - fitted.zoom) < 1e-6 && Math.abs(view.scrollX - fitted.scrollX) < 0.5 && Math.abs(view.scrollY - fitted.scrollY) < 0.5;
      if (untouched) fitCanvas(fitted.asNote);
      else {
        const zoom = view.zoom.value;
        api.updateScene({ appState: { scrollX: view.scrollX + (view.width - last.width) / (2 * zoom), scrollY: view.scrollY + (view.height - last.height) / (2 * zoom) }, captureUpdate: CaptureUpdateAction.NEVER });
      }
      last = { width: view.width, height: view.height };
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => settle(10));
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [api, fitCanvas]);

  // 엔진이 준비되면 지난 편집을 되돌리기 기록으로 쌓고, 화면에 맞추고, 지금 도구를 켠다
  useEffect(() => {
    if (api === null || loaded === null) return;
    const frame = requestAnimationFrame(() => {
      for (const scene of loaded.replay) {
        const all = api.getSceneElementsIncludingDeleted();
        const baseElement = all.find((element) => element.id === BASE_ID) as (ExcalidrawElement & { fileId: string }) | undefined;
        if (baseElement === undefined) break;
        const next: ExcalidrawElement[] = [...sceneFrame(scene.crop, baseElement.fileId), ...sceneElements(scene)];
        const kept = new Set(next.map((element) => element.id));
        const removed = all.filter((element) => !kept.has(element.id) && element.id !== CANVAS_ID && !element.isDeleted).map((element) => newElementWith(element, { isDeleted: true }));
        api.updateScene({ elements: [...next, ...removed], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      }
      fitCanvas(true);
      activateTool(api, toolRef.current, styleRef.current, scale);
      initialJson.current = JSON.stringify(sceneFromElements(base, api.getSceneElementsIncludingDeleted(), isCanvas, backgroundRef.current));
      rootRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [api, loaded, base, scale, fitCanvas]);

  const chooseTool = useCallback(
    (next: ToolId): void => {
      if (api === null) return;
      // 자르는 중에 다른 도구를 고르면 자르기를 적용한다
      if (cropModeRef.current !== null && next !== "crop") finishCrop(true);
      if (next === "crop") {
        if (cropModeRef.current === null) startCrop();
        return;
      }
      clearSelection(api);
      lastDrawn.current = null;
      activateTool(api, next, styleRef.current, scale);
      setTool(next);
    },
    // startCrop 는 api·base 만 읽는다
    [api, cropping, scale],
  );

  /** 그림 파일을 넣는다. at 이 있으면 그 화면 자리에, 없으면 보이는 범위 가운데에. 넣은 그림을 고른 채 둔다 */
  const insertPictures = useCallback(
    async (blobs: readonly Blob[], at: { readonly clientX: number; readonly clientY: number } | null): Promise<void> => {
      if (api === null || blobs.length === 0) return;
      const all = api.getSceneElementsIncludingDeleted();
      const limit = pictureLimit(resultArea(base, all, cropOf(all)));
      try {
        const pictures = await Promise.all(blobs.map((blob) => readPicture(blob, limit)));
        const state = api.getAppState();
        const visible = { w: state.width / state.zoom.value, h: state.height / state.zoom.value };
        const center = at === null ? { x: visible.w / 2 - state.scrollX, y: visible.h / 2 - state.scrollY } : viewportCoordsToSceneCoords(at, state);
        // 여러 장이면 조금씩 비껴 놓는다
        const step = 24 / state.zoom.value;
        const added = pictures.map((picture, index) => pictureElement(picture, { x: center.x + index * step, y: center.y + index * step }, fittedSize(picture, visible)));
        if (toolRef.current !== "select") chooseTool("select");
        api.addFiles(pictures.map(pictureFile));
        api.updateScene({
          elements: [...api.getSceneElementsIncludingDeleted(), ...added],
          appState: { selectedElementIds: Object.fromEntries(added.map((element) => [element.id, true])) } as never,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      } catch (cause) {
        onError(imageEditorText().pictureReadFailed, cause);
      }
    },
    [api, base, chooseTool, onError],
  );

  insertPicturesRef.current = insertPictures;

  /**
   * 엔진끼리 복사한 개체를 PPT 처럼 원본 옆에 붙인다. 원본이 남아 있으면 붙일 때마다 조금씩 더 비껴 놓고, 없으면(잘라 내기) 그 자리에.
   * 엔진은 커서 자리에 붙이므로 붙이기 직전에 커서 자리를 그곳으로 알린다
   */
  const placePaste = (elements: readonly ExcalidrawElement[]): void => {
    if (api === null || elements.length === 0) return;
    // 원본이 그 자리에 남아 있는지는 같은 종류·같은 자리로 본다(클립보드의 개체는 ID 가 바뀌어 올 수 있다)
    const sameSpot = (a: ExcalidrawElement, b: ExcalidrawElement): boolean => a.type === b.type && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
    const live = liveElements(api);
    const key = elements.map((element) => `${element.type}:${Math.round(element.x)}:${Math.round(element.y)}`).join(",");
    const run = pasteRun.current?.key === key ? pasteRun.current : { key, count: 0 };
    run.count += 1;
    pasteRun.current = run;
    const shift = elements.some((element) => live.some((other) => sameSpot(element, other))) ? run.count * PASTE_OFFSET * scale : 0;
    const [minX, minY, maxX, maxY] = getCommonBounds(elements);
    const state = api.getAppState();
    const clientX = ((minX + maxX) / 2 + shift + state.scrollX) * state.zoom.value + state.offsetLeft;
    const clientY = ((minY + maxY) / 2 + shift + state.scrollY) * state.zoom.value + state.offsetTop;
    document.dispatchEvent(new PointerEvent("pointermove", { clientX, clientY }));
  };

  /** 고른 그림 자르기를 켠다(엔진의 그림 자르기) */
  /** 고른 그림을 돌리거나 뒤집는다(되돌리기 한 단계) */
  const turnPicture = (turn: PictureTurn): void => {
    if (api === null || pictureState === null) return;
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((element) => (element.id === pictureState.id && isPicture(element) ? newElementWith(element, turnedPicture(element, turn) as never) : element)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const startPictureCrop = (): void => {
    if (api === null || pictureState === null) return;
    api.updateScene({ appState: { croppingElementId: pictureState.id } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };

  /** 그림 자르기를 마친다. 취소면 자르기 전 모양으로 되돌린다 */
  const finishPictureCrop = (apply: boolean): void => {
    if (api === null) return;
    const start = cropStart.current;
    const restore = !apply && start !== null;
    api.updateScene({
      ...(restore
        ? { elements: api.getSceneElementsIncludingDeleted().map((element) => (element.id === start.id ? newElementWith(element, { x: start.x, y: start.y, width: start.width, height: start.height, crop: (start as ExcalidrawElement & { crop: unknown }).crop } as never) : element)) }
        : {}),
      appState: { croppingElementId: null, isCropping: false } as never,
      captureUpdate: restore ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
    });
  };

  /**
   * 고른 그림의 배경을 지운다. 늘 지우기 전 그림에서 다시 지운다(허용 범위를 바꿔도 쌓이지 않게).
   * mark 가 있으면 누른 자리를 하나 더한다
   */
  const removalQueue = useRef<Promise<void>>(Promise.resolve());
  const removePictureBackground = (id: string, tolerance: number, spot?: readonly [number, number]): Promise<void> => {
    // 차례로 돈다: 앞 계산이 끝난 그림에 누른 자리를 더해야 늦게 끝난 계산이 앞 결과를 덮지 않는다
    removalQueue.current = removalQueue.current.then(() => removeNow(id, tolerance, spot));
    return removalQueue.current;
  };
  const removeNow = async (id: string, tolerance: number, spot?: readonly [number, number]): Promise<void> => {
    if (api === null) return;
    const target = liveElements(api).find((element) => element.id === id);
    if (target === undefined || !isPicture(target)) return;
    const removed = pictureRemoval(target);
    const source = removed?.source ?? (target.fileId as string);
    const file = api.getFiles()[source];
    if (file === undefined) return;
    try {
      const pixels = await pictureImageData(file.dataURL);
      const clicksOf = (list: readonly PictureMark[]) => list.map(([u, v, keep]) => ({ x: u * pixels.width, y: v * pixels.height, keep: keep === 1 }));
      let marks: PictureMark[] = [...(removed?.marks ?? [])];
      if (spot !== undefined) {
        // 누른 자리가 지워져 있으면 되살리고, 남아 있으면 지운다
        const current = removeEdgeBackground(pixels, tolerance, clicksOf(marks));
        const x = Math.min(pixels.width - 1, Math.max(0, Math.round(spot[0] * pixels.width)));
        const y = Math.min(pixels.height - 1, Math.max(0, Math.round(spot[1] * pixels.height)));
        const erased = (current.data[(y * pixels.width + x) * 4 + 3] ?? 255) < 128;
        marks = [...marks, [spot[0], spot[1], erased ? 1 : 0]];
      }
      const picture = await pictureFromImageData(removeEdgeBackground(pixels, tolerance, clicksOf(marks)));
      api.addFiles([pictureFile(picture)]);
      api.updateScene({
        elements: api.getSceneElementsIncludingDeleted().map((element) => (element.id === target.id ? newElementWith(element as typeof target, { fileId: picture.id as never, customData: { ...element.customData, pictureSource: source, tolerance, removalMarks: marks } }) : element)),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    } catch (cause) {
      onError(imageEditorText().pictureReadFailed, cause);
    }
  };

  /** 그림을 지우기 전 그림·데이터로 둔다 */
  const setPictureFile = (id: string, fileId: string, customData: Record<string, unknown> | undefined): void => {
    if (api === null) return;
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((element) => (element.id === id ? newElementWith(element as ExcalidrawElement & { type: "image" }, { fileId: fileId as never, customData: customData ?? {} }) : element)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  /** 배경 지우기 모드에 들어간다. 지운 적이 없으면 기본 범위로 먼저 지운다 */
  const startRemoval = async (): Promise<void> => {
    if (api === null || pictureState === null) return;
    const target = liveElements(api).find((element) => element.id === pictureState.id);
    if (target === undefined || !isPicture(target)) return;
    setRemoval({ id: target.id, start: { fileId: target.fileId as string, customData: target.customData } });
    if (pictureRemoval(target) === null) await removePictureBackground(target.id, DEFAULT_TOLERANCE);
    if (host !== null) focusEngine(host);
  };

  /** 배경 지우기를 마친다. 취소면 들어올 때의 그림으로 돌린다 */
  const finishRemoval = (apply: boolean): void => {
    const session = removalRef.current;
    if (session === null) return;
    if (!apply) setPictureFile(session.id, session.start.fileId, session.start.customData);
    setRemoval(null);
    if (host !== null) focusEngine(host);
  };

  /** 원래 그림으로 돌리고 배경 지우기를 마친다 */
  const resetRemoval = (): void => {
    const session = removalRef.current;
    if (api === null || session === null) return;
    const target = liveElements(api).find((element) => element.id === session.id);
    const removed = target === undefined ? null : pictureRemoval(target);
    if (target !== undefined && removed !== null) {
      const { pictureSource: _source, tolerance: _tolerance, removalMarks: _marks, ...rest } = target.customData ?? {};
      setPictureFile(target.id, removed.source, rest);
    }
    setRemoval(null);
    if (host !== null) focusEngine(host);
  };

  const markRef = useRef<(spot: readonly [number, number]) => void>(() => {});
  markRef.current = (spot) => {
    const session = removalRef.current;
    if (session === null) return;
    // 처음 지우기가 끝나기 전(허용 범위가 아직 없다)에 누른 자리도 버리지 않고 그 뒤에 차례로 지운다
    void removePictureBackground(session.id, pictureState?.tolerance ?? DEFAULT_TOLERANCE, spot);
  };

  /** 자르기를 켠다. 틀은 지금 결과 범위(자르기가 없으면 넓힌 캔버스 전체), 자를 수 있는 범위는 자르기 전 캔버스 */
  const startCrop = (): void => {
    if (api === null) return;
    const all = api.getSceneElementsIncludingDeleted();
    const bounds = canvasArea(base, all);
    const current = cropOf(all);
    const rect = current === null ? bounds : intersect(current, bounds) ?? bounds;
    api.setActiveTool({ type: "selection" });
    clearSelection(api);
    setCropMode({ rect, bounds });
    setTool("crop");
  };

  /** 자르기를 마친다. 적용하면 범위를 장면에 남긴다(되돌리기 기록에 남는다). 캔버스 전체면 자르기를 없앤다 */
  const finishCrop = (apply: boolean): void => {
    const mode = cropModeRef.current;
    if (api === null || mode === null) return;
    if (apply) setCrop(sameRect(mode.rect, mode.bounds) ? null : mode.rect);
    cropModeRef.current = null;
    setCropMode(null);
    activateTool(api, "select", styleRef.current, scale);
    setTool("select");
  };

  /** 결과 범위를 장면에 남긴다(되돌리기 기록에 남는다). null 이면 자르기를 없앤다 */
  const setCrop = (next: SceneRect | null): void => {
    if (api === null) return;
    const all = api.getSceneElementsIncludingDeleted();
    const before = cropOf(all);
    const unchanged = next === null ? before === null : before !== null && sameRect(before, next);
    if (unchanged) return;
    const existing = all.find((element) => element.id === CROP_ID);
    const elements =
      existing === undefined
        ? next === null
          ? all
          : all.flatMap((element) => (element.id === BASE_ID ? [element, cropElement(next)] : [element]))
        : all.map((element) =>
            element.id === CROP_ID ? newElementWith(element, next === null ? { isDeleted: true } : { x: next.x, y: next.y, width: next.w, height: next.h, isDeleted: false }) : element,
          );
    api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    syncCanvas();
  };

  /** 고른 곡선 위를 우클릭하면 점 추가·삭제 메뉴를 연다. 조절점 위면 그 점을 지울 수 있다 */
  /** 우클릭한 자리의 곡선 점 항목. 곡선이 아니면 null */
  const curveMenuAt = (clientX: number, clientY: number): { readonly id: string; readonly at: readonly [number, number]; readonly remove: number | null } | null => {
    if (api === null || handledLine === null || !hitsSelection(api, clientX, clientY)) return null;
    const appState = api.getAppState();
    const scenePoint = viewportCoordsToSceneCoords({ clientX, clientY }, appState);
    const data = connectorOf(handledLine);
    if (data?.kind !== "curved") return null;
    const reach = CURVE_HANDLE_REACH / appState.zoom.value;
    const handles = data.curve.length === 0 ? [] : curveHandles(handledLine);
    const index = handles.findIndex(([x, y]) => Math.hypot(x - scenePoint.x, y - scenePoint.y) <= reach);
    return { id: handledLine.id, at: [scenePoint.x, scenePoint.y], remove: index < 0 ? null : index };
  };

  /** 우클릭 메뉴를 연다. 엔진이 누른 개체를 고른 뒤에 본다 */
  const openStageMenu = (clientX: number, clientY: number): void => {
    window.setTimeout(() => {
      if (api === null) return;
      const curve = curveMenuAt(clientX, clientY);
      const order = selectedElements(api).some((element) => !isFrameElement(element));
      const grouping = groupingOf(selectedElements(api).filter((element) => element.id !== BASE_ID));
      if (curve !== null || order) setStageMenu({ x: clientX, y: clientY, curve, order, grouping });
    }, 0);
  };

  /** 우클릭 메뉴 항목 */
  const stageMenuItems = (menu: NonNullable<typeof stageMenu>): ContextMenuEntry[] => {
    if (api === null) return [];
    const { curve } = menu;
    const curveItems: ContextMenuEntry[] =
      curve === null
        ? []
        : [
            { label: text.addCurvePoint, run: () => addCurvePoint(api, curve.id, curve.at) },
            ...(curve.remove === null ? [] : [{ label: text.removeCurvePoint, run: () => removeCurvePoint(api, curve.id, curve.remove ?? 0) }]),
          ];
    const orderItems: ContextMenuEntry[] = menu.order
      ? [
          { label: text.bringToFront, shortcut: "Ctrl+Shift+]", run: () => orderSelection("front") },
          { label: text.bringForward, shortcut: "Ctrl+]", run: () => orderSelection("forward") },
          { label: text.sendBackward, shortcut: "Ctrl+[", run: () => orderSelection("backward") },
          { label: text.sendToBack, shortcut: "Ctrl+Shift+[", run: () => orderSelection("back") },
        ]
      : [];
    const groupItems: ContextMenuEntry[] = [
      ...(menu.grouping.canGroup ? [{ label: text.group, shortcut: "Ctrl+G", run: () => regroup("group") }] : []),
      ...(menu.grouping.canUngroup ? [{ label: text.ungroup, shortcut: "Ctrl+Shift+G", run: () => regroup("ungroup") }] : []),
    ];
    return [...curveItems, MENU_SEPARATOR, ...groupItems, MENU_SEPARATOR, ...orderItems];
  };

  /** 고른 개체의 앞뒤 순서를 바꾼다(되돌리기에 남는다) */
  /** 개체 목록에서 고른다. Ctrl·Shift 는 더하거나 뺀다 */
  const pickObject = (item: ObjectItem, additive: boolean): void => {
    if (api === null) return;
    if (!additive) {
      selectElements(api, item.pickIds);
      return;
    }
    const current = new Set(Object.keys(api.getAppState().selectedElementIds).filter((id) => api.getAppState().selectedElementIds[id]));
    const picked = item.memberIds.some((id) => current.has(id));
    for (const id of item.memberIds) current.delete(id);
    selectElements(api, picked ? [...current] : [...current, ...item.pickIds]);
  };

  /** 개체 목록에서 끌어 놓은 개체(고른 것 중 하나면 고른 것 모두)를 기준 개체 앞이나 뒤로 옮긴다 */
  const moveObject = (draggedId: string, anchorId: string, side: "front" | "back"): void => {
    if (api === null) return;
    const all = api.getSceneElementsIncludingDeleted().filter((element) => !isEffectOverlay(element));
    const items = objectItems(all, isObjectFloor);
    const dragged = items.find((item) => item.id === draggedId);
    if (dragged === undefined) return;
    const current = new Set(Object.keys(api.getAppState().selectedElementIds).filter((id) => api.getAppState().selectedElementIds[id]));
    const draggedPicked = dragged.memberIds.some((id) => current.has(id));
    const moving = draggedPicked ? items.filter((item) => item.memberIds.some((id) => current.has(id))) : [dragged];
    api.updateScene({ elements: placeBeside(all, new Set(moving.flatMap((item) => item.memberIds)), anchorId, side, isObjectFloor), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    if (!draggedPicked) selectElements(api, dragged.pickIds);
  };

  const orderSelection = (move: OrderMove): void => {
    if (api === null) return;
    const selected = new Set(Object.keys(api.getAppState().selectedElementIds));
    if (selected.size === 0) return;
    api.updateScene({ elements: reorder(api.getSceneElementsIncludingDeleted().filter((element) => !isEffectOverlay(element)), selected, move, isFrameElement), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  };

  /** 고른 것을 한 묶음으로 묶거나, 고른 묶음을 한 겹 푼다(PPT). 번호 자체의 묶음은 풀지 않는다 */
  const regroup = (action: "group" | "ungroup"): void => {
    if (api === null) return;
    const picked = selectedElements(api).filter((element) => element.id !== BASE_ID);
    const { canGroup, canUngroup } = groupingOf(picked);
    if (action === "group" ? !canGroup : !canUngroup) return;
    const all = api.getSceneElementsIncludingDeleted();
    const pickedIds = new Set(picked.map((element) => element.id));
    const changes = action === "group" ? groupedIds(all, pickedIds, crypto.randomUUID()) : ungroupedIds(all, pickedIds);
    const regrouped = all.map((element) => {
      const groupIds = changes.get(element.id);
      return groupIds === undefined ? element : newElementWith(element, { groupIds: [...groupIds] });
    });
    // 묶으면 안의 개체가 맨 위 개체 자리로 모이고, 풀면 그 자리에 남는다(PPT)
    api.updateScene({
      elements: action === "group" ? stacked(regrouped.filter((element) => !isEffectOverlay(element)), isFrameElement) : regrouped,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    // 푼 뒤에도 같은 것을 골라 둔다. 도형 안 글은 도형이 데려간다
    const unbound = (id: string): boolean => {
      const element = all.find((candidate) => candidate.id === id);
      return element !== undefined && !(element.type === "text" && element.containerId !== null);
    };
    selectElements(api, [...new Set([...pickedIds, ...changes.keys()])].filter(unbound));
  };

  /** 캔버스 크기를 정한다. 왼쪽 위는 그대로다 */
  const resizeCanvas = (width: number, height: number): void => {
    if (api === null) return;
    const current = cropOf(api.getSceneElementsIncludingDeleted()) ?? { x: 0, y: 0, w: base.w, h: base.h };
    const next = { x: current.x, y: current.y, w: width, h: height };
    setCrop(current.x === 0 && current.y === 0 && width === base.w && height === base.h ? null : next);
  };

  /** 캔버스 배경색을 바꾼다 */
  const changeBackground = (color: string): void => {
    if (api === null || color === backgroundRef.current) return;
    backgroundRef.current = color;
    setBackground(color);
    syncCanvas();
  };

  /** 캔버스를 그린 것에 맞춘다(둘레에 여백을 둔다) */
  const fitCanvasToContent = (): void => {
    if (api === null) return;
    const marks = liveElements(api).filter((element) => !isFrameElement(element) && element.id !== BASE_ID);
    if (marks.length === 0) return;
    const [minX, minY, maxX, maxY] = getCommonBounds(marks);
    const margin = Math.round(CANVAS_MARGIN * scale);
    const x = Math.floor(minX - margin);
    const y = Math.floor(minY - margin);
    setCrop({ x, y, w: Math.min(CANVAS_MAX, Math.ceil(maxX + margin) - x), h: Math.min(CANVAS_MAX, Math.ceil(maxY + margin) - y) });
  };

  /** 휠은 엔진(확대·화면 이동)에 넘긴다. 자르기 틀이 캔버스를 덮고 있어서다 */
  const forwardWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    const canvas = hostRef.current?.querySelector("canvas.interactive");
    canvas?.dispatchEvent(
      new WheelEvent("wheel", { deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, clientX: event.clientX, clientY: event.clientY, bubbles: true, cancelable: true }),
    );
  };

  // 넣은 그림도 가리기 영역만큼 뭉갠다: 걸린 그림마다 뭉갠 부분만 있는 그림을 바로 위에 겹친다(저장하지 않는다)
  const syncEffectOverlays = useCallback(() => {
    if (api === null) return;
    const all = api.getSceneElementsIncludingDeleted();
    const cropping = api.getAppState().croppingElementId;
    const targets = effectTargets(all, effectRegions(all.filter((element) => !element.isDeleted) as never)).filter((target) => target.picture.id !== cropping);
    const ready = new Map<string, string>();
    const stale: EffectTarget[] = [];
    for (const target of targets) {
      const made = overlayFiles.current.get(target.picture.id);
      if (made !== undefined && made.key === effectTargetKey(target)) ready.set(target.picture.id, made.fileId);
      else stale.push(target);
    }
    const staleKey = stale.map(effectTargetKey).join("\n");
    if (stale.length > 0 && staleKey !== overlayPending.current) {
      overlayPending.current = staleKey;
      window.clearTimeout(overlayTimer.current);
      overlayTimer.current = window.setTimeout(() => {
        void (async () => {
          const files = api.getFiles();
          const made: BinaryFileData[] = [];
          for (const target of stale) {
            const source = files[target.picture.fileId as string];
            if (source === undefined) continue;
            const fileId = `effect-${target.picture.id}-${(overlaySerial.current += 1)}`;
            made.push(await renderEffectOverlay(target, source, fileId));
            overlayFiles.current.set(target.picture.id, { key: effectTargetKey(target), fileId });
          }
          if (made.length > 0) api.addFiles(made);
          overlayPending.current = "";
          syncEffectOverlaysRef.current();
        })().catch((cause: unknown) => onError(imageEditorText().pictureReadFailed, cause));
      }, 120);
    }
    // 끌어 옮기는 동안처럼 아직 다시 만들지 않은 그림은 겹치지 않는다
    const next = all.filter((element) => !isEffectOverlay(element)).flatMap((element): ExcalidrawElement[] => {
      const fileId = ready.get(element.id);
      return fileId === undefined || element.type !== "image" ? [element] : [element, effectOverlayElement(element, fileId)];
    });
    const signature = (list: readonly ExcalidrawElement[]): string => list.map((element) => (isEffectOverlay(element) && element.type === "image" ? `${element.id}=${element.fileId}` : element.id)).join(",");
    if (signature(next) === signature(all)) return;
    api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.NEVER });
  }, [api]);
  const syncEffectOverlaysRef = useRef(syncEffectOverlays);
  syncEffectOverlaysRef.current = syncEffectOverlays;

  // 가리기 영역이 바뀌면 원본에 다시 구워 바탕을 바꾼다. 되돌리기 기록에는 남기지 않는다
  const scheduleBake = useCallback(() => {
    // 캔버스의 바탕은 배경색이다(가리기를 구울 사진이 없다)
    if (api === null || loaded === null || isCanvas) return;
    const regions = effectRegions(liveElements(api) as never);
    const key = effectsKey(regions);
    if (key === bakedKey.current) return;
    bakedKey.current = key;
    window.clearTimeout(bakeTimer.current);
    bakeTimer.current = window.setTimeout(() => {
      void (async () => {
        const serial = (bakeSerial.current += 1);
        const dataURL = await canvasDataUrl(bakeEffects(loaded.image, regions));
        if (serial !== bakeSerial.current) return;
        const fileId = `base-${serial}`;
        // 엔진은 새 이미지를 읽는 동안 그 자리를 빈 칸으로 그린다. 새 바탕은 투명하게 겹쳐 두고
        // 옛 바탕을 아래에 남겼다가, 다 읽힌 뒤에 바꾼다(깜빡이지 않게).
        // 파일은 그 파일을 쓰는 요소를 둔 뒤에 넘긴다. 엔진은 넘겨받는 순간 쓰는 요소가 있어야 바로 읽는다
        api.updateScene({
          elements: api.getSceneElementsIncludingDeleted().flatMap((element) => {
            if (element.id === PREVIOUS_BASE_ID) return [];
            if (element.id !== BASE_ID) return [element];
            const previous = { ...element, id: PREVIOUS_BASE_ID } as ExcalidrawElement;
            return [previous, newElementWith(element as ExcalidrawElement & { type: "image" }, { fileId, opacity: 0 } as never)];
          }),
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        api.addFiles([imageFile(fileId, dataURL)]);
        const preload = new Image();
        preload.src = dataURL;
        await preload.decode().catch(() => undefined);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (serial !== bakeSerial.current) return;
        api.updateScene({
          elements: api
            .getSceneElementsIncludingDeleted()
            .filter((element) => element.id !== PREVIOUS_BASE_ID)
            .map((element) => (element.id === BASE_ID ? newElementWith(element, { opacity: 100 }) : element)),
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      })();
    }, 120);
  }, [api, loaded]);

  const onChange = useCallback(
    (_elements: readonly ExcalidrawElement[], appState: AppState): void => {
      if (api === null) return;
      setZoom(appState.zoom.value);
      if (appState.croppingElementId === null) cropStart.current = null;
      else if (cropStart.current?.id !== appState.croppingElementId) cropStart.current = liveElements(api).find((element) => element.id === appState.croppingElementId) ?? null;
      const pickedIds = Object.keys(appState.selectedElementIds).filter((id) => appState.selectedElementIds[id]);
      const onePicture = pickedIds.length === 1 ? liveElements(api).find((element) => element.id === pickedIds[0] && isPicture(element)) : undefined;
      const removal = onePicture === undefined ? null : pictureRemoval(onePicture);
      const nextPictureKey = onePicture === undefined ? "" : `${onePicture.id}:${appState.croppingElementId === onePicture.id}:${removal?.tolerance ?? ""}`;
      // 다른 것을 고르면 배경 지우기를 마친다(적용)
      if (removalRef.current !== null && onePicture?.id !== removalRef.current.id) setRemoval(null);
      if (nextPictureKey !== pictureKey.current) {
        pictureKey.current = nextPictureKey;
        setPictureState(onePicture === undefined ? null : { id: onePicture.id, cropping: appState.croppingElementId === onePicture.id, tolerance: removal?.tolerance ?? null });
      }
      // 개체 목록은 줄이 바뀔 때만 다시 그린다
      const items = objectItems(api.getSceneElementsIncludingDeleted(), isObjectFloor);
      const nextObjectsKey = items.map((item) => `${item.id}:${item.kind}:${item.text ?? ""}:${item.color ?? ""}:${item.parts}`).join("|");
      if (nextObjectsKey !== objectsKey.current) {
        objectsKey.current = nextObjectsKey;
        setObjects(items);
      }
      // 고른 개체가 바뀌면 패널이 그 개체의 설정을 보인다
      const ids = Object.keys(appState.selectedElementIds).filter((id) => appState.selectedElementIds[id]).sort().join(",");
      // 묶거나 풀면 고른 요소는 그대로고 고른 묶음만 바뀐다
      const groupsKey = Object.keys(appState.selectedGroupIds).filter((id) => appState.selectedGroupIds[id]).sort().join(",");
      if (`${ids}|${groupsKey}` !== selectionKey.current) {
        selectionKey.current = `${ids}|${groupsKey}`;
        setPickedIds(new Set(ids === "" ? [] : ids.split(",")));
        const picked = ids === "" ? [] : selectedElements(api).filter((element) => element.id !== BASE_ID);
        const live = liveElements(api);
        const first = picked[0];
        const kinds = [...new Set(picked.map((element) => kindOf(element, live)).filter((kind): kind is PanelKind => kind !== null))];
        setSelection({ kind: first === undefined ? null : kindOf(first, live), kinds, count: picked.length });
        setShapeTraits({
          labeled: first !== undefined && live.some((element) => element.type === "text" && element.containerId === first.id),
          roundable: first === undefined ? toolRef.current !== "ellipse" : picked.every((element) => element.type !== "ellipse"),
        });
        if (first !== undefined) setStyle((current) => ({ ...current, ...styleOf(first, live, scale) }));
      }
      // 글쓰기를 마치면 빈 상자를 지우고 텍스트 도구로 돌아간다
      const editing = appState.editingTextElement !== null;
      if (editing) {
        textEditStarted.current = true;
        alignEditingText(api, styleRef.current);
      }
      const frame = editing ? textBoxFrame(api) : null;
      // 같은 위치면 그대로 둔다(새 값을 넣으면 엔진이 다시 그리고 onChange 가 또 불려 끝없이 돈다)
      setTextFrame((current) =>
        frame === null || current === null
          ? frame
          : current.left === frame.left && current.top === frame.top && current.width === frame.width && current.height === frame.height
            ? current
            : frame,
      );
      if (editing) {
        const editingText = appState.editingTextElement;
        editingBox.current = editingText !== null && editingText.type === "text" ? editingText.containerId : null;
      }
      if (wasEditingText.current && !editing) {
        removeEmptyTextBoxes(api);
        const box = editingBox.current;
        const kept = box !== null && liveElements(api).some((element) => element.id === box);
        if (textEscape.current) {
          textEscape.current = false;
          setTool("select");
          activateTool(api, "select", styleRef.current, scale);
          if (kept) api.updateScene({ appState: { selectedElementIds: { [box]: true } }, captureUpdate: CaptureUpdateAction.NEVER });
        } else if (toolRef.current === "text") activateTool(api, "text", styleRef.current, scale);
      }
      wasEditingText.current = editing;
      const nextView = { scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom.value };
      setView((current) => (current.scrollX === nextView.scrollX && current.scrollY === nextView.scrollY && current.zoom === nextView.zoom ? current : nextView));
      // 연결선을 묶인 도형에 맞춰 다시 그린다. 도형을 끄는 동안에도 따라오고, 새로 그리는 선과 끌고 있는 연결선은 엔진에 맡긴다
      const draggingConnector = appState.cursorButton === "down" && selectedElements(api).some((element) => connectorOf(element) !== null);
      if (appState.newElement === null && !draggingConnector) relayoutConnectors(api);
      const pickedNow = selectedElements(api);
      const single = pickedNow.length === 1 ? pickedNow[0] : undefined;
      const kind = single === undefined ? undefined : connectorOf(single)?.kind;
      const curve = single !== undefined && kind !== undefined ? single : null;
      setHandledLine((current) => (current?.id === curve?.id && current?.version === curve?.version ? current : curve));
      // 연결선은 앱이 길을 그린다. 엔진의 점 손잡이 대신 앱의 끝 손잡이·조절점을 보인다
      if (curve !== null && appState.selectedLinearElement !== null) api.updateScene({ appState: { selectedLinearElement: null }, captureUpdate: CaptureUpdateAction.NEVER });
      setAutoCounterNext(nextCounterNumber(liveElements(api)));
      if (counterPlan.current !== null) setCounterNext(plannedCounterNext(counterPlan.current, new Set(liveElements(api).map((element) => element.id))));
      syncCanvas();
      scheduleBake();
      syncEffectOverlays();
    },
    [api, scale, scheduleBake, syncCanvas],
  );

  // 엔진의 누르기·떼기를 받아 도구의 뜻을 입힌다(번호 찍기, 글상자, 형광펜·가리기 표시)
  useEffect(() => {
    if (api === null) return;
    const host = hostRef.current;
    // 엔진보다 먼저(캡처 단계) 지금 요소를 적어 둔다. 엔진은 누르는 순간 새 요소를 만든다
    const snapshot = (event: PointerEvent): void => {
      knownIds.current = new Set(api.getSceneElementsIncludingDeleted().map((element) => element.id));
      toolAtDown.current = toolRef.current;
      // 앱 손잡이(곡선·직선 끝, 조절점)는 스스로 끈다. 엔진 화면을 누른 것만 다룬다
      if (!(event.target instanceof HTMLCanvasElement)) return;
      // 그리는 도구로 고른 개체(손잡이 포함)를 누르면 이번 끌기만 선택 도구로 옮기거나 크기를 바꾼다. 다른 곳은 새로 그린다
      if (event.button !== 0 || !SELECTS_DRAWN.has(toolRef.current)) return;
      if (hitsSelection(api, event.clientX, event.clientY)) {
        adjusting.current = true;
        api.setActiveTool({ type: "selection" });
      } else {
        // 고른 것 풀기를 엔진에 맡기면 되돌리기 한 단계가 된다(Ctrl+Z 가 그린 것 대신 고르기를 되돌린다)
        selectElements(api, []);
      }
    };
    host?.addEventListener("pointerdown", snapshot, true);
    // 화살표·선 도구로 도형에 다가가면 붙을 연결점을 보인다(PPT 연결선)
    const showSites = (event: PointerEvent): void => {
      if (toolRef.current !== "arrow" && toolRef.current !== "line") return;
      const point = viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, api.getAppState());
      setSiteHover(siteAt(api, [point.x, point.y], api.getAppState().newElement?.id ?? null));
    };
    const hideSites = (): void => setSiteHover(null);
    host?.addEventListener("pointermove", showSites, true);
    host?.addEventListener("pointerleave", hideSites);
    // 도형·연결선을 두 번 누르면 엔진이 안에 글 넣기를 연다. 연결선이 아닌 지난 화살표·선은 점 편집이다.
    // 글상자를 두 번 누르면 글을 고친다. 그 밖(빈 곳 글 넣기, 번호 숫자 고치기)과 점 편집 중의 두 번 누르기는 엔진에 넘기지 않는다.
    // 앱이 글쓰기를 열 때 보내는 두 번 누르기(isTrusted 아님)는 그대로 둔다
    const pointEdit = (event: MouseEvent): void => {
      if (host === null || !event.isTrusted) return;
      // 화살표·선 도구로 고른 개체 밖을 두 번 누르면 넘기지 않는다. 엔진이 방금 지운 짧은 선의 점 편집으로 들어갈 수 있다
      const drawingLine = toolRef.current === "arrow" || toolRef.current === "line";
      if (drawingLine && !hitsSelection(api, event.clientX, event.clientY)) {
        event.stopPropagation();
        return;
      }
      if (!drawingLine && toolRef.current !== "select") return;
      if (api.getAppState().editingLinearElement !== null) {
        event.stopPropagation();
        return;
      }
      const picked = selectedElements(api);
      const target = picked[0];
      if (picked.length === 1 && target !== undefined && takesLabel(target)) return;
      // 넣은 그림은 엔진이 자르기로 들어간다
      if (picked.length === 1 && target !== undefined && target.type === "image") return;
      if (picked.length === 1 && target !== undefined && (target.type === "arrow" || target.type === "line") && roleOf(target) !== "highlight") {
        event.stopPropagation();
        sendModKey(host, { key: "Enter", code: "Enter" });
        return;
      }
      if (target !== undefined && isTextBoxPart(target, liveElements(api))) return;
      event.stopPropagation();
    };
    host?.addEventListener("dblclick", pointEdit, true);
    // 펜은 필압 흉내를 끈다(마우스로 쓰는 앱이다). 엔진은 필압이 0.5(마우스)면 속도로 필압을 흉내 내 천천히 그은 곳을 굵게 그린다.
    // 누르는 순간부터 0.5 가 아닌 값을 넘겨, 그리는 동안과 놓은 뒤의 굵기가 같고 일정하게 한다. 펜 태블릿의 실제 필압은 그대로 쓴다
    const steadyPen = (event: PointerEvent): void => {
      if (toolRef.current !== "pen" || event.pointerType !== "mouse" || host === null || !(event.target instanceof Node) || !host.contains(event.target)) return;
      Object.defineProperty(event, "pressure", { value: MOUSE_PEN_PRESSURE });
    };
    window.addEventListener("pointerdown", steadyPen, true);
    window.addEventListener("pointermove", steadyPen, true);
    // PPT 처럼 Ctrl 을 누른 채 끌면 사본을 끌어 놓는다(Shift 를 더하면 가로·세로로만). 엔진은 Alt 로 사본을 만드니 Alt 로 넘긴다
    // 끌지 않고 Ctrl+클릭만 하면 누른 개체를 고른 것에 더하거나 뺀다(PPT). 엔진이 누른 개체를 고른 뒤에 앞서 고른 것과 합친다
    let copyDrag = false;
    let toggle: { readonly x: number; readonly y: number; readonly before: ReadonlySet<string> } | null = null;
    const pickedNow = (): Set<string> => {
      const ids = api.getAppState().selectedElementIds;
      return new Set(Object.keys(ids).filter((id) => ids[id]));
    };
    /** 엔진이 고르기를 마친 뒤에 합칠 일. 그 전에 다음 누르기가 오면 먼저 끝낸다(빠른 연속 Ctrl+클릭) */
    let pendingToggle: (() => void) | null = null;
    const finishToggle = (): void => {
      if (toggle === null) return;
      const { before } = toggle;
      toggle = null;
      const merge = (): void => {
        pendingToggle = null;
        const hit = [...pickedNow()];
        const removing = hit.length > 0 && hit.every((id) => before.has(id));
        selectElements(api, removing ? [...before].filter((id) => !hit.includes(id)) : [...new Set([...before, ...hit])]);
      };
      pendingToggle = merge;
      window.setTimeout(() => {
        if (pendingToggle === merge) merge();
      }, 0);
    };
    const ctrlToCopy = (event: PointerEvent): void => {
      // PPT 처럼 끄는 도중에 Ctrl 을 눌러도 사본이 된다(누르는 순간이 아니어도)
      if (event.type === "pointerdown") pendingToggle?.();
      if (event.type === "pointerdown") copyDrag = toolRef.current === "select" && event.target instanceof HTMLCanvasElement && host !== null && host.contains(event.target);
      if (!copyDrag) return;
      if (event.type === "pointerdown") toggle = event.ctrlKey || event.metaKey ? { x: event.clientX, y: event.clientY, before: pickedNow() } : null;
      else if (event.type === "pointermove" && toggle !== null && Math.hypot(event.clientX - toggle.x, event.clientY - toggle.y) > TOGGLE_SLOP_PX) toggle = null;
      if (event.type === "pointerup") {
        copyDrag = false;
        if (event.ctrlKey || event.metaKey) finishToggle();
        toggle = null;
      }
      if (!event.ctrlKey && !event.metaKey) return;
      Object.defineProperty(event, "altKey", { value: true });
      Object.defineProperty(event, "ctrlKey", { value: false });
      Object.defineProperty(event, "metaKey", { value: false });
    };
    // 배경 지우기 중에는 그림을 누르면 그 자리를 지우거나 남긴다(엔진에는 넘기지 않는다). 그림 밖은 엔진이 받는다(다른 것을 고르면 마친다)
    const eraseAt = (event: PointerEvent): void => {
      const session = removalRef.current;
      if (session === null || host === null || !(event.target instanceof HTMLCanvasElement) || !host.contains(event.target)) return;
      const picture = liveElements(api).find((element) => element.id === session.id);
      if (picture === undefined || !isPicture(picture)) return;
      const spot = pictureSpot(picture, viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, api.getAppState()));
      if (spot === null) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      focusEngine(host);
      markRef.current(spot);
    };
    host?.addEventListener("pointerdown", eraseAt, true);
    window.addEventListener("pointerdown", ctrlToCopy, true);
    window.addEventListener("pointermove", ctrlToCopy, true);
    window.addEventListener("pointerup", ctrlToCopy, true);
    // 그림 파일 붙여넣기는 엔진보다 먼저 받는다(엔진은 그림 파일을 앱 처리 전에 거절한다)
    const pastePicture = (event: ClipboardEvent): void => {
      const pasted = pictureFilesOf(event.clipboardData);
      if (pasted.length === 0 || askingClose.current) return;
      const target = event.target;
      if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type !== "file")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void insertPicturesRef.current(pasted, null);
    };
    window.addEventListener("paste", pastePicture, true);
    const stopDown = api.onPointerDown((_tool, state) => {
      pointerOrigin.current = { x: state.origin.x, y: state.origin.y };
    });
    const stopUp = api.onPointerUp((_tool, _state, event) => {
      const straight = event.shiftKey;
      // 누를 때의 도구·자리·요소를 뗀 순간에 붙잡는다. 마무리는 엔진이 요소를 만든 뒤(다음 틈)에 하는데,
      // 바쁠 때는 그 사이에 다음 누르기가 먼저 와서 이 값들을 덮는다(빠르게 찍은 번호가 빠지거나 겹쳤다)
      // 떼자마자 다른 도구 키를 눌러도 누를 때의 도구로 마무리한다
      const current = toolAtDown.current;
      const origin = pointerOrigin.current;
      const known = knownIds.current;
      const adjusted = adjusting.current;
      adjusting.current = false;
      window.setTimeout(() => {
        // 고른 개체를 다 끌었으면 그리던 도구로 돌아가고 그 개체는 고른 채 둔다
        if (adjusted) {
          const ids = selectedElements(api).map((element) => element.id);
          activateTool(api, current, styleRef.current, scale);
          selectElements(api, ids);
          return;
        }
        // 화살표·선은 끌어서만 그린다. 누르기만 하면 엔진이 점을 이어 찍는 모드로 들어가 끝없이 그려지므로 바로 마치고, 점처럼 짧은 선은 지운다
        if ((current === "arrow" || current === "line") && host !== null && api.getAppState().multiElement !== null) {
          sendKey(host, { key: "Escape", code: "Escape" });
          window.setTimeout(() => {
            const stray = liveElements(api).filter((element) => !known.has(element.id) && (element.type === "arrow" || element.type === "line") && Math.hypot(element.width, element.height) < 4);
            removeElements(api, stray);
          }, 0);
          return;
        }
        // 엔진이 이 누르기로 만든 요소. 빠르게 연달아 누르면 앞 누르기의 마무리가 넣은 번호가 아직 적어 둔 요소에 없을 수 있어, 앱이 넣은 것은 뺀다
        const created = liveElements(api).filter((element) => !known.has(element.id) && !appAddedIds.current.has(element.id));
        const currentStyle = styleRef.current;
        if (current === "counter" && origin !== null && created.length === 0) {
          // 정해 둔 다음 번호가 있으면 그 번호를 찍고 하나 올린다
          const chosen = counterNextRef.current;
          const counterIds = addCounter(api, origin.x, origin.y, currentStyle, scale, chosen ?? nextCounterNumber(liveElements(api)));
          for (const id of counterIds) appAddedIds.current.add(id);
          lastDrawn.current = { tool: current, ids: counterIds };
          selectElements(api, counterIds);
          if (chosen !== null && counterPlan.current !== null) {
            counterPlan.current = withStamp(counterPlan.current, counterIds, chosen);
            counterNextRef.current = chosen + 1;
            setCounterNext(chosen + 1);
          }
          return;
        }
        if (current === "text" && host !== null) {
          const drawn = finishNewElements(api, current, created, currentStyle, scale);
          const target = drawn ?? (origin === null ? undefined : textBoxAt(liveElements(api), origin.x, origin.y)) ?? (origin === null ? undefined : createTextBox(api, origin.x, origin.y, null, null, currentStyle, scale));
          if (target !== undefined) {
            appAddedIds.current.add(target.id);
            lastDrawn.current = { tool: current, ids: [target.id] };
            textEditStarted.current = false;
            startTextEdit(api, host, target, currentStyle, scale, () => textEditStarted.current);
          }
          return;
        }
        if (created.length > 0) {
          finishNewElements(api, current, created, currentStyle, scale, straight);
          lastDrawn.current = { tool: current, ids: created.map((element) => element.id) };
          if (SELECTS_DRAWN.has(current)) selectElements(api, created.map((element) => element.id));
        }
      }, 0);
    });
    return () => {
      host?.removeEventListener("pointerdown", snapshot, true);
    host?.removeEventListener("pointermove", showSites, true);
    host?.removeEventListener("pointerleave", hideSites);
      host?.removeEventListener("dblclick", pointEdit, true);
      host?.removeEventListener("pointerdown", eraseAt, true);
      window.removeEventListener("pointerdown", ctrlToCopy, true);
      window.removeEventListener("pointermove", ctrlToCopy, true);
      window.removeEventListener("pointerup", ctrlToCopy, true);
      window.removeEventListener("paste", pastePicture, true);
      window.removeEventListener("pointerdown", steadyPen, true);
      window.removeEventListener("pointermove", steadyPen, true);
      stopDown();
      stopUp();
    };
  }, [api, scale]);

  /**
   * 패널에서 바꾼 설정이 들어갈 개체: 고른 개체, 없으면 쓰고 있는 글상자, 없으면 지금 도구로 방금 그린 개체(PowerPoint 에서 그린 도형이 골라진 채 남는 것과 같다).
   * 아무것도 없으면 앞으로 그릴 것에만 들어간다
   */
  const styleTargets = (engine: Api): ExcalidrawElement[] => {
    const picked = selectedElements(engine).filter((element) => element.id !== BASE_ID);
    if (picked.length > 0) return picked;
    const live = liveElements(engine);
    const editing = engine.getAppState().editingTextElement;
    if (editing !== null && editing.type === "text" && editing.containerId !== null) {
      const box = live.find((element) => element.id === editing.containerId);
      if (box !== undefined) return [box];
    }
    const drawn = lastDrawn.current;
    if (drawn === null || drawn.tool !== toolRef.current) return [];
    return live.filter((element) => drawn.ids.includes(element.id));
  };

  const changeStyle = useCallback(
    (patch: Partial<EditorStyle>): void => {
      const color = patch.color ?? patch.fillColor ?? patch.highlightColor ?? patch.textBackground ?? patch.textBorder ?? null;
      const next = color === null ? { ...styleRef.current, ...patch } : withRecentColor({ ...styleRef.current, ...patch }, color);
      setStyle(next);
      styleRef.current = next;
      if (api === null) return;
      const targets = styleTargets(api);
      // 개체마다 제 설정에 바꾼 것만 얹는다. 여럿을 골라도 바꾸지 않은 설정(굵기·채우기 등)은 저마다 그대로다
      if (targets.length > 0) {
        const live = liveElements(api);
        applyStyle(api, targets, patch, (element) => ({ ...next, ...styleOf(element, live, scale), ...patch }), scale);
      }
      if (toolRef.current !== "select" && toolRef.current !== "crop") api.updateScene({ appState: toolAppState(toolRef.current, next, scale) as AppState, captureUpdate: CaptureUpdateAction.NEVER });
    },
    [api, scale],
  );

  const leave = useCallback(async (): Promise<void> => {
    if (saving) return;
    if (api === null || loaded === null) {
      onClose();
      return;
    }
    removeEmptyTextBoxes(api);
    const scene = sceneFromElements(base, api.getSceneElementsIncludingDeleted(), isCanvas, backgroundRef.current);
    if (JSON.stringify(scene) === initialJson.current) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSave(scene, await renderComposite(loaded.image, scene, api.getFiles()), newPictures(api.getSceneElements(), api.getFiles(), storedPictures.current));
      rememberEdit(imageId, initial, scene);
      onClose();
    } catch (cause) {
      onError(imageEditorText().saveFailed, cause);
      setSaving(false);
    }
  }, [saving, api, loaded, base, imageId, initial, onSave, onClose, onError]);

  // 편집기가 열린 채 창을 닫으려 하면(X·Alt+F4) 늘 묻는다. 종료하면 바꾼 것은 저장한다([완료]와 같다)
  useEffect(() => {
    if (api === null || loaded === null) return;
    return window.devnote.app.onBeforeClose(async () => {
      const scene = sceneFromElements(base, api.getSceneElementsIncludingDeleted(), isCanvas, backgroundRef.current);
      const changed = JSON.stringify(scene) !== initialJson.current;
      askingClose.current = true;
      const choice = await new Promise<QuitEditorChoice>((resolve) => setAskClose({ changed, answer: resolve }));
      askingClose.current = false;
      setAskClose(null);
      if (choice === "cancel") return false;
      if (!changed) return true;
      try {
        await onSave(scene, await renderComposite(loaded.image, scene, api.getFiles()), newPictures(api.getSceneElements(), api.getFiles(), storedPictures.current));
        return true;
      } catch (cause) {
        onError(imageEditorText().saveFailed, cause);
        return false;
      }
    });
  }, [api, loaded, base, onSave, onError]);

  // 키: 도구 글자는 앱 도구로, Esc 는 한 단계씩 물러나고 물러날 것이 없으면 닫는다(설계서 5.2). 엔진의 다른 한 글자 단축키는 막는다
  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => {});
  keyHandler.current = (event: KeyboardEvent): void => {
    if (!event.isTrusted || api === null || askingClose.current) return;
    const target = event.target as HTMLElement | null;
    // 열린 우클릭 메뉴의 키(Esc·방향키·Enter)는 메뉴가 받는다
    if (target?.closest("[role='menu']") != null) return;
    // 글을 치는 칸(글상자·숫자 칸)에서만 키를 넘긴다. 슬라이더·버튼에 포커스가 있어도 도구 단축키는 먹는다
    if (labelTyping.current !== null && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // 바로 치기로 글쓰기가 열리는 동안 친 글자는 모았다가 함께 넣는다(열린 칸에 먼저 들어가면 넣을 때 지워진다)
      event.preventDefault();
      event.stopPropagation();
      labelTyping.current += event.key;
      return;
    }
    if (labelTyping.current !== null && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      labelEscape.current = true;
      return;
    }
    const typing =
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && ["text", "number", "search"].includes(target.type)) ||
      api.getAppState().editingTextElement !== null;
    if (typing) {
      // 글쓰기를 Esc 로 마치면(엔진이 마친다) 선택 도구로 바꾸고 그 상자를 고른다(Figma·PowerPoint 처럼)
      if (event.key === "Escape") textEscape.current = true;
      return;
    }
    // 되돌리기·다시 실행은 키 입력이 패널(슬라이더·단추)에 있어도 편집기에 보낸다. 엔진은 자기 틀 안에서 온 키만 읽는다
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.code === "KeyZ" || event.code === "KeyY") && host !== null && !(target !== null && host.contains(target))) {
      event.preventDefault();
      event.stopPropagation();
      sendModKey(host, { key: event.key, code: event.code, shiftKey: event.shiftKey });
      return;
    }
    // 배경 지우기: Enter 는 적용, Esc 는 취소
    if (removalRef.current !== null && (event.key === "Enter" || event.key === "Escape")) {
      finishRemoval(event.key === "Enter");
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // 그림 자르기: Enter 는 적용(엔진이 마친다), Esc 는 처음 모양으로 되돌리고 마친다
    if (api.getAppState().croppingElementId !== null) {
      if (event.key === "Escape" && cropStart.current !== null) {
        finishPictureCrop(false);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === "Enter" || event.key === "Escape") return;
    }
    if (cropModeRef.current !== null) {
      // 자르는 중: Enter 는 적용, Esc 는 취소. 다른 키는 받지 않는다(도구 글자로 다른 도구를 고르면 적용한다)
      if (event.key === "Enter") finishCrop(true);
      else if (event.key === "Escape") finishCrop(false);
      else if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && toolByKey(event.key) !== undefined) chooseTool(toolByKey(event.key)?.id ?? "select");
      else if (!((event.ctrlKey || event.metaKey) && (event.key === "=" || event.key === "-" || event.key === "0"))) return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // 붙여넣기는 포인터가 패널 위에 있어도 받는다(엔진은 포인터 아래가 그림판일 때만 받는다). 붙일 자리는 placePaste 가 다시 정한다
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "v" && hostRef.current !== null) {
      const stage = hostRef.current.getBoundingClientRect();
      document.dispatchEvent(new PointerEvent("pointermove", { clientX: stage.left + stage.width / 2, clientY: stage.top + stage.height / 2 }));
      return;
    }
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const picked = selectedElements(api).filter((element) => element.id !== BASE_ID);
    // 점 편집 중에는 Esc·Ctrl+Enter 로 엔진이 점 편집을 마친다
    const appNow = api.getAppState();
    if ((appNow.editingLinearElement !== null || appNow.multiElement !== null) && (event.key === "Escape" || event.key === "Enter")) return;
    // 묶기·풀기(PPT 단축키). 엔진 것을 쓰지 않는다(번호의 동그라미·숫자 묶음까지 푼다)
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyG") {
      event.preventDefault();
      event.stopPropagation();
      regroup(event.shiftKey ? "ungroup" : "group");
      return;
    }
    // 앞뒤 순서(PPT 단축키). 엔진 것을 쓰지 않는다(바탕 밑으로 보내면 안 보인다)
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.code === "BracketRight" || event.code === "BracketLeft")) {
      event.preventDefault();
      event.stopPropagation();
      if (picked.length > 0) orderSelection(event.code === "BracketRight" ? (event.shiftKey ? "front" : "forward") : event.shiftKey ? "back" : "backward");
      return;
    }
    // 고른 도형·연결선·글상자 하나에서 Enter 는 엔진이 안에 글 넣기를 연다. 그 밖은 막는다
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      const selected = selectedElements(api);
      const only = selected[0];
      if (selected.length > 0 && !(selected.length === 1 && only !== undefined && (isTextBoxPart(only, liveElements(api)) || takesLabel(only)))) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey) {
      void leave();
    } else if (event.key === "Escape") {
      // 도구 → 선택 풀기 → 닫기([완료]와 같이 저장한다)
      if (toolRef.current !== "select") chooseTool("select");
      else if (picked.length > 0) clearSelection(api);
      else void leave();
    } else if (plain && /^[1-9]$/.test(event.key) && picked.length > 0 && picked.every((element) => roleOf(element) === "counter") && new Set(picked.map((element) => counterGroupOf(element))).size === 1 && picked[0] !== undefined) {
      // 번호 하나(동그라미와 숫자 한 묶음)를 골랐을 때
      setCounterNumber(api, picked[0], Number(event.key));
    } else if (plain && event.key.length === 1 && event.key !== " " && picked.length === 1 && picked[0] !== undefined && takesLabel(picked[0]) && host !== null) {
      // 도형·연결선 하나를 고른 채 글자를 치면 그 안에 쓴다(PPT). 도구 단축키는 고른 것이 없을 때 쓴다
      event.preventDefault();
      event.stopPropagation();
      labelTyping.current = event.key;
      typeIntoLabel(api, host, () => labelTyping.current ?? "", () => {
        labelTyping.current = null;
        if (!labelEscape.current) return;
        labelEscape.current = false;
        // 글쓰기 칸에서 Esc 를 누른 것과 같이 마치고 그 상자를 골라 둔다
        const editor = host.querySelector<HTMLTextAreaElement>("textarea.excalidraw-wysiwyg");
        if (editor === null) return;
        textEscape.current = true;
        editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      });
    } else if (plain && !event.shiftKey && event.key.toUpperCase() === PICTURE_KEY) {
      pictureInput.current?.click();
    } else if (plain && !event.shiftKey && event.key.length === 1 && toolByKey(event.key) !== undefined) {
      chooseTool(toolByKey(event.key)?.id ?? "select");
    } else if (plain && event.key.length === 1 && event.key !== " ") {
      // 엔진의 다른 도구 단축키(마름모·지우개·레이저 등)는 쓰지 않는다
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => keyHandler.current(event);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  const panelKind = selection.count > 0 ? selection.kind : (TOOL_KIND[tool] ?? null);
  const host = hostRef.current;
  const text = imageEditorText();

  return (
    <div
      ref={rootRef}
      className="image-editor"
      role="dialog"
      aria-label={text.editorTitle}
      tabIndex={-1}
      // 노트 편집기·명령 팔레트의 단축키가 받지 않게 여기서 멈춘다
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="image-editor-bar">
        <div className="image-editor-history">
          <button type="button" className="image-editor-icon" aria-label={text.undo} title={text.undoTitle(shortcutLabel("Ctrl+Z"))} onClick={() => host !== null && sendModKey(host, { key: "z", code: "KeyZ" })}>
            <Undo2 size={15} aria-hidden />
          </button>
          <button type="button" className="image-editor-icon" aria-label={text.redo} title={text.redoTitle(shortcutLabel("Ctrl+Shift+Z"))} onClick={() => host !== null && sendModKey(host, { key: "z", code: "KeyZ", shiftKey: true })}>
            <Redo2 size={15} aria-hidden />
          </button>
          </div>
        <div className="image-editor-title">
          <span>{text.editorTitle}</span>
          {caption !== "" && <span className="image-editor-caption">{caption}</span>}
        </div>
        <button type="button" className="image-editor-back" title={text.doneTitle(shortcutLabel("Ctrl+Enter"))} onClick={() => void leave()} disabled={saving}>
          <Check size={14} aria-hidden />
          {text.done}
          <kbd>Esc</kbd>
        </button>
      </div>
      <div className="image-editor-body">
        <ToolRail tool={tool} onChange={chooseTool} onInsertPicture={() => pictureInput.current?.click()} />
        <input
          ref={pictureInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
          multiple
          hidden
          aria-label={imageEditorText().insertPicture}
          onChange={(event) => {
            const chosen = [...(event.currentTarget.files ?? [])];
            event.currentTarget.value = "";
            void insertPictures(chosen, null);
          }}
        />
        <div
          ref={hostRef}
          className={removal === null ? "image-stage" : "image-stage marking"}
          onContextMenuCapture={(event) => {
            event.preventDefault();
            openStageMenu(event.clientX, event.clientY);
          }}
          onDragOverCapture={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onDropCapture={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void insertPictures(pictureFilesOf(event.dataTransfer), { clientX: event.clientX, clientY: event.clientY });
          }}
        >
          {loaded !== null && (
            <Excalidraw
              initialData={loaded.initialData}
              theme="light"
              langCode={engineLanguageCode()}
              excalidrawAPI={setApi}
              onChange={onChange}
              // 엔진끼리 복사한 개체만 원본 옆에 붙여 넣는다(글은 받지 않는다. 그림 파일은 앞에서 앱이 받는다)
              onPaste={(data) => {
                const known = api?.getFiles() ?? {};
                const accepted = data.elements !== undefined && data.elements !== null && Object.keys(data.files ?? {}).every((id) => known[id] !== undefined);
                if (accepted) placePaste(data.elements as readonly ExcalidrawElement[]);
                return accepted;
              }}
              UIOptions={{
                canvasActions: { changeViewBackgroundColor: false, clearCanvas: false, export: false, loadScene: false, saveAsImage: false, saveToActiveFile: false, toggleTheme: false },
                tools: { image: false },
              }}
            />
          )}
          {textFrame !== null && <div className="image-text-frame" style={textFrame} aria-hidden />}
          {appliedCrop !== null && cropMode === null && (
            <div
              className="image-result-mask"
              aria-hidden
              style={{ left: (appliedCrop.x + view.scrollX) * view.zoom, top: (appliedCrop.y + view.scrollY) * view.zoom, width: appliedCrop.w * view.zoom, height: appliedCrop.h * view.zoom }}
            />
          )}
          {cropMode !== null && (
            <CropOverlay
              rect={cropMode.rect}
              bounds={cropMode.bounds}
              view={view}
              onChange={(rect) => setCropMode((current) => (current === null ? null : { ...current, rect }))}
              onApply={() => finishCrop(true)}
              onWheel={forwardWheel}
            />
          )}
          {api !== null && handledLine !== null && cropMode === null && <ConnectorHandles api={api} element={handledLine} view={view} onSite={setSiteHover} />}
          {siteHover !== null && cropMode === null && <ConnectionSites site={siteHover} view={view} />}
          <div className="image-zoom" role="group" aria-label={text.zoom}>
            <span className="image-zoom-size" title={text.resultSizeTitle}>
              {resultSize}
            </span>
            <button
              type="button"
              title={text.zoomToFit}
              aria-label={text.zoomToFit}
              onClick={() => fitCanvas()}
            >
              <Maximize size={13} aria-hidden />
            </button>
            <button type="button" title={text.zoomOutTitle(shortcutLabel("Ctrl+-"))} aria-label={text.zoomOut} onClick={() => host !== null && sendModKey(host, { key: "-", code: "Minus" })}>
              <Minus size={13} aria-hidden />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" title={text.zoomInTitle(shortcutLabel("Ctrl++"))} aria-label={text.zoomIn} onClick={() => host !== null && sendModKey(host, { key: "=", code: "Equal" })}>
              <Plus size={13} aria-hidden />
            </button>
          </div>
        </div>
        {askClose !== null && <QuitEditorDialog message={askClose.changed ? text.quitSavesEdits : text.quitEditorOpen} onChoose={askClose.answer} />}
        <StylePanel
          kind={panelKind}
          selectedKinds={selection.count > 0 ? selection.kinds : []}
          tool={tool}
          selectedCount={selection.count}
          style={style}
          traits={shapeTraits}
          picture={
            pictureState === null
              ? null
              : {
                  cropping: pictureState.cropping,
                  onCrop: startPictureCrop,
                  onFinishCrop: finishPictureCrop,
                  removal: removal !== null && removal.id === pictureState.id ? { tolerance: pictureState.tolerance ?? DEFAULT_TOLERANCE } : null,
                  onStartRemoval: () => void startRemoval(),
                  onTolerance: (tolerance) => void removePictureBackground(pictureState.id, tolerance),
                  onResetRemoval: resetRemoval,
                  onFinishRemoval: finishRemoval,
                  onTurn: turnPicture,
                }
          }
          objects={{ items: objects, picked: pickedIds, onPick: pickObject, onMove: moveObject }}
          canvas={
            isCanvas
              ? {
                  width: Number(resultSize.split("×")[0]?.trim() ?? base.w),
                  height: Number(resultSize.split("×")[1]?.trim() ?? base.h),
                  background,
                  onResize: resizeCanvas,
                  onFit: fitCanvasToContent,
                  onBackground: changeBackground,
                }
              : null
          }
          onChange={changeStyle}
          counter={{
            next: counterNext ?? autoCounterNext,
            onNext: (value) => {
              const start = Math.min(999, Math.max(1, Math.round(value)));
              counterPlan.current = startCounterPlan(start);
              setCounterNext(start);
            },
          }}
          crop={
            cropping
              ? {
                  onApply: () => finishCrop(true),
                  onCancel: () => finishCrop(false),
                  onReset: () => setCropMode((current) => (current === null ? null : { ...current, rect: current.bounds })),
                }
              : null
          }
        />
      </div>
      {/* 엔진 층 위에 띄운다 */}
      {stageMenu !== null && api !== null && (
        <ContextMenu
          x={stageMenu.x}
          y={stageMenu.y}
          items={stageMenuItems(stageMenu)}
          onClose={() => setStageMenu(null)}
        />
      )}
    </div>
  );
}
