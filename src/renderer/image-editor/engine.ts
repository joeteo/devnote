import { CaptureUpdateAction, convertToExcalidrawElements, getCommonBounds, isLinearElement, newElementWith, restoreElements, sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { centerCounterLabels, centered, counterCircleStyle, counterGroupOf, counterLabelOf, counterSkeletons, nextCounterNumber } from "./counter-labels.js";
import { roleOf } from "./effects.js";
import { BASE_ID, isFrameElement } from "./excalidraw-scene.js";
import { EFFECT_BACKGROUND } from "./migrate-v1.js";
import { bendOf, connectorOf, curveRatio, hasDrawnRoute, isBindable, layoutConnectors, linearGeometry, pickSite, segmentAxis, withConnector, type ShapeSite } from "./connectors.js";
import { withScaledHead, type ConnectorKind, type Side } from "@shared/scene/marks.js";
import { simplifyPoints, smoothPoints, straightStroke, type Point } from "./stroke-smoothing.js";
import { isTranslucent, levelOf, levelValue, textPx, translucent, type EditorStyle, type TextAlign, type TextVerticalAlign } from "./style.js";
import type { ToolId } from "./tools.js";
import { IS_MAC } from "../ui/platform.js";

/**
 * 엔진(Excalidraw)을 앱의 도구·스타일로 다룬다. 화면은 앱 것이고, 그리기·고르기·되돌리기는 엔진이 한다(설계서 5절).
 */

export type Api = ExcalidrawImperativeAPI;
type Element = ExcalidrawElement;

const SANS = 2;
/** 엔진은 자유 곡선을 굵기의 몇 배로 그린다. 펜·형광펜은 이만큼 나눠 다른 선과 같은 굵기로 보이게 한다 */
const PEN_WIDTH_FACTOR = 6;
const HIGHLIGHT_WIDTH_FACTOR = 5;
/** 텍스트 상자·가리기 영역을 끄는 동안 보이는 안내 선 */
const GUIDE = "#868e96";

function fillOf(style: EditorStyle): string {
  if (style.fill === "none") return "transparent";
  return style.fill === "translucent" ? translucent(style.fillColor) : style.fillColor;
}

/** 도구마다 다음에 그릴 개체의 모양(엔진의 currentItem*) */
export function toolAppState(tool: ToolId, style: EditorStyle, scale: number): Partial<AppState> {
  const common: Partial<AppState> = {
    currentItemStrokeColor: style.color,
    currentItemBackgroundColor: "transparent",
    currentItemFillStyle: "solid",
    currentItemStrokeWidth: levelValue("width", style.width, scale),
    currentItemStrokeStyle: style.lineStyle,
    currentItemRoughness: 0,
    currentItemOpacity: 100,
    currentItemFontFamily: SANS,
    currentItemFontSize: textPx(style, scale),
    currentItemTextAlign: "left",
    currentItemRoundness: "sharp",
    // 엔진 방식: 곧게 그려지고, 고른 뒤 가운데 점을 끌면 매끄럽게 휜다
    currentItemArrowType: "round",
    currentItemStartArrowhead: style.arrowEnds === "both" ? style.arrowHead : null,
    currentItemEndArrowhead: style.arrowHead,
    // 선 끝은 앱이 연결점에 붙인다(엔진이 그리는 동안 끝을 도형에 끌어당기지 않게 한다)
    isBindingEnabled: false,
  };
  switch (tool) {
    case "rect":
    case "ellipse":
    case "diamond":
      return { ...common, currentItemBackgroundColor: fillOf(style), currentItemRoundness: style.rounded ? "round" : "sharp", currentItemTextAlign: "center" };
    case "highlight":
      return { ...common, currentItemStrokeColor: style.highlightColor, currentItemStrokeWidth: levelValue("highlightWidth", style.highlightWidth, scale) / HIGHLIGHT_WIDTH_FACTOR, currentItemOpacity: levelValue("highlightOpacity", style.highlightOpacity, 1), currentItemStrokeStyle: "solid" };
    case "arrow":
      return { ...common, currentItemArrowType: engineArrowType(style.arrowKind), currentItemTextAlign: "center", currentItemStrokeWidth: levelValue("width", style.arrowWidth, scale) };
    case "line":
      // 선도 머리 없는 화살표로 그린다. 엔진은 화살표만 도형에 묶는다
      return { ...common, currentItemArrowType: engineArrowType(style.lineKind), currentItemTextAlign: "center", currentItemStartArrowhead: null, currentItemEndArrowhead: null, currentItemStrokeWidth: levelValue("width", style.lineWidth, scale) };
    case "pen":
      return { ...common, currentItemStrokeWidth: levelValue("width", style.penWidth, scale) / PEN_WIDTH_FACTOR, currentItemStrokeStyle: "solid" };
    case "text":
      return {
        ...common,
        currentItemStrokeColor: style.textBorder ?? GUIDE,
        currentItemStrokeStyle: style.textBorder === null ? "dashed" : "solid",
        currentItemStrokeWidth: Math.max(1, scale * 1.5),
        currentItemBackgroundColor: style.textBackground ?? "transparent",
      };
    case "mosaic":
    case "blur":
    case "spotlight":
      return { ...common, currentItemStrokeColor: GUIDE, currentItemStrokeStyle: "dashed", currentItemStrokeWidth: Math.max(1, scale * 1.5) };
    default:
      return common;
  }
}

/** 연결선 종류 → 엔진 화살표 방식. 꺾인 선·곡선은 곧게 그린 뒤 앱이 길을 계산한다 */
function engineArrowType(kind: ConnectorKind): AppState["currentItemArrowType"] {
  return kind === "curved" ? "round" : "sharp";
}

/** 앱의 도구를 엔진 도구로 켠다. 그린 뒤에도 같은 도구가 남는다(locked) */
export function activateTool(api: Api, tool: ToolId, style: EditorStyle, scale: number): void {
  api.updateScene({ appState: toolAppState(tool, style, scale) as AppState, captureUpdate: CaptureUpdateAction.NEVER });
  switch (tool) {
    case "select":
    case "crop":
      api.setActiveTool({ type: "selection" });
      return;
    case "rect":
    case "text":
    case "mosaic":
    case "blur":
    case "spotlight":
      api.setActiveTool({ type: "rectangle", locked: true });
      return;
    case "ellipse":
      api.setActiveTool({ type: "ellipse", locked: true });
      return;
    case "diamond":
      api.setActiveTool({ type: "diamond", locked: true });
      return;
    case "arrow":
    case "line":
      api.setActiveTool({ type: "arrow", locked: true });
      return;
    case "pen":
    case "highlight":
      api.setActiveTool({ type: "freedraw", locked: true });
      return;
    case "counter":
      api.setActiveTool({ type: "custom", customType: "counter", locked: true });
      return;
  }
}

export function liveElements(api: Api): Element[] {
  return api.getSceneElements().filter((element) => !isFrameElement(element) && !element.isDeleted) as Element[];
}

function boundTextOf(elements: readonly Element[], container: Element): ExcalidrawTextElement | undefined {
  const id = container.boundElements?.find((bound) => bound.type === "text")?.id;
  return elements.find((element): element is ExcalidrawTextElement => element.id === id && element.type === "text");
}

function replaceElements(api: Api, changed: readonly Element[], capture: boolean): void {
  const byId = new Map(changed.map((element) => [element.id, element]));
  const all = api.getSceneElementsIncludingDeleted();
  const added = changed.filter((element) => !all.some((existing) => existing.id === element.id));
  api.updateScene({
    elements: [...all.map((element) => byId.get(element.id) ?? element), ...added],
    captureUpdate: capture ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
  });
}

/** 번호를 찍는다. value 를 주지 않으면 남은 번호 중 가장 큰 것 + 1 */
export function addCounter(api: Api, x: number, y: number, style: EditorStyle, scale: number, value = nextCounterNumber(liveElements(api))): string[] {
  const radius = levelValue("counterRadius", style.counterSize, scale);
  const group = `counter-${Date.now().toString(36)}-${Math.round(Math.random() * 1e6).toString(36)}`;
  const made = convertToExcalidrawElements(counterSkeletons(x, y, radius, value, style.counterFill, style.counterText, group, style.counterBorder) as never);
  replaceElements(api, centerCounterLabels(made), true);
  return made.map((element) => element.id);
}

/** 고른 번호의 숫자를 바꾼다 */
export function setCounterNumber(api: Api, counter: Element, value: number): void {
  const elements = liveElements(api);
  const circle = counter.type === "ellipse" ? counter : elements.find((element) => element.type === "ellipse" && counterGroupOf(element) !== undefined && counterGroupOf(element) === counterGroupOf(counter));
  if (circle === undefined) return;
  const label = counterLabelOf(elements, circle);
  if (label === undefined) return;
  const [refreshed] = restoreElements([newElementWith(label, { text: String(value), originalText: String(value) })], null, { refreshDimensions: true });
  if (refreshed !== undefined) replaceElements(api, [centered(refreshed as ExcalidrawTextElement, circle)], true);
}

/** 화면에 보이는 엔진 캔버스(마우스를 받는 쪽) */
function interactiveCanvas(host: HTMLElement): HTMLCanvasElement | null {
  return host.querySelector<HTMLCanvasElement>("canvas.interactive") ?? (Array.from(host.querySelectorAll<HTMLCanvasElement>(".excalidraw canvas")).at(-1) ?? null);
}

/** 장면 좌표 한 점을 엔진 캔버스에서 두 번 누른다(글상자 고치기·이미지 자르기 시작) */
export function doubleClickAt(api: Api, host: HTMLElement, sceneX: number, sceneY: number): void {
  // 엔진이 방금 바뀐 장면을 그린 뒤(두 프레임 뒤)에 보낸다
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const canvas = interactiveCanvas(host);
      if (canvas === null) return;
      const point = sceneCoordsToViewportCoords({ sceneX, sceneY }, api.getAppState());
      canvas.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: point.x, clientY: point.y }));
    }),
  );
}

/**
 * 텍스트 상자에 글을 쓰기 시작한다. 엔진은 상자를 두 번 누르면 상자 안 글을 고치므로, 같은 입력을 보낸다.
 * 새 글자의 색·크기는 지금 스타일을 따른다.
 */
export function startTextEdit(api: Api, host: HTMLElement, container: Element, style: EditorStyle, scale: number, started: () => boolean): void {
  api.setActiveTool({ type: "selection" });
  api.updateScene({
    appState: { currentItemStrokeColor: style.color, currentItemFontSize: textPx(style, scale), currentItemFontFamily: SANS, currentItemTextAlign: style.textAlign, selectedElementIds: {} },
    captureUpdate: CaptureUpdateAction.NEVER,
  });
  const centerX = container.x + container.width / 2;
  const centerY = container.y + container.height / 2;
  doubleClickAt(api, host, centerX, centerY);
  // 바쁠 때 엔진이 첫 입력을 놓쳐 글쓰기가 시작되지 않았으면 한 번 더 보낸다(이미 쓰고 마쳤으면 보내지 않는다)
  window.setTimeout(() => {
    if (!started() && api.getAppState().editingTextElement === null) doubleClickAt(api, host, centerX, centerY);
  }, 400);
}

/** 글상자이거나 글상자 안의 글인가 */
export function isTextBoxPart(element: Element, elements: readonly Element[]): boolean {
  if (roleOf(element) === "textbox") return true;
  if (element.type !== "text" || element.containerId === null) return false;
  const container = elements.find((candidate) => candidate.id === element.containerId);
  return container !== undefined && roleOf(container) === "textbox";
}

/** 글을 쓰고 있는 글상자의 화면 위치(편집 화면 기준 px). 화면 = (장면 + scroll) × zoom */
export function textBoxFrame(api: Api): { left: number; top: number; width: number; height: number } | null {
  const appState = api.getAppState();
  const editing = appState.editingTextElement;
  if (editing === null || editing.type !== "text" || editing.containerId === null) return null;
  const container = liveElements(api).find((element) => element.id === editing.containerId);
  if (container === undefined || roleOf(container) !== "textbox") return null;
  const zoom = appState.zoom.value;
  return {
    left: (container.x + appState.scrollX) * zoom,
    top: (container.y + appState.scrollY) * zoom,
    width: container.width * zoom,
    height: container.height * zoom,
  };
}

/** 상자 안 글의 여백(엔진과 같다) */
const BOUND_TEXT_PADDING = 5;

/** 상자 안 글을 가로·세로 정렬에 맞춰 놓는다. 엔진이 글을 고칠 때 쓰는 위치 계산과 같다 */
export function placeBoundText(container: Element, text: ExcalidrawTextElement): Element {
  const inner = container.width - BOUND_TEXT_PADDING * 2;
  const x =
    text.textAlign === "center"
      ? container.x + (container.width - text.width) / 2
      : text.textAlign === "right"
        ? container.x + BOUND_TEXT_PADDING + inner - text.width
        : container.x + BOUND_TEXT_PADDING;
  const y =
    text.verticalAlign === "middle"
      ? container.y + (container.height - text.height) / 2
      : text.verticalAlign === "bottom"
        ? container.y + container.height - BOUND_TEXT_PADDING - text.height
        : container.y + BOUND_TEXT_PADDING;
  return newElementWith(text, { x, y } as never);
}

/**
 * 글 크기·정렬을 바꾼 뒤 엔진처럼 글을 다시 잰다(상자 폭에서 줄을 바꾸고 폭·높이를 새로 잰다. 안 하면 예전 크기로 그려 흐리고 잘린다).
 * 글이 상자보다 길면 상자 높이를 늘린다(PowerPoint 의 "도형을 텍스트 크기에 맞춤")
 */
export function fitBoundText(container: Element, text: ExcalidrawTextElement): { container: Element; text: Element } {
  const restored = restoreElements([container, text] as never, null, { refreshDimensions: true, repairBindings: true });
  const box = (restored.find((element) => element.id === container.id) ?? container) as Element;
  const measured = (restored.find((element) => element.id === text.id) ?? text) as ExcalidrawTextElement;
  const needed = measured.height + BOUND_TEXT_PADDING * 2;
  const grown = needed > box.height ? newElementWith(box, { height: needed }) : box;
  return { container: grown, text: placeBoundText(grown, measured) };
}

/** 쓰기 시작한 상자 글에 지금 정렬을 입힌다(엔진은 상자 글을 가운데·세로 가운데로 시작한다. 기본은 왼쪽 위) */
export function alignEditingText(api: Api, style: EditorStyle): void {
  const editing = api.getAppState().editingTextElement;
  if (editing === null || editing.type !== "text" || editing.containerId === null) return;
  const elements = liveElements(api);
  const container = elements.find((element) => element.id === editing.containerId);
  const text = elements.find((element): element is ExcalidrawTextElement => element.id === editing.id && element.type === "text");
  if (container === undefined || roleOf(container) !== "textbox" || text === undefined) return;
  if (text.textAlign === style.textAlign && text.verticalAlign === style.textVerticalAlign) return;
  const aligned = newElementWith(text, { textAlign: style.textAlign, verticalAlign: style.textVerticalAlign } as never) as ExcalidrawTextElement;
  replaceElements(api, [placeBoundText(container, aligned)], false);
}

/** 지금 스타일로 텍스트 상자를 만든다. 폭이 없으면 글자 크기에 맞춘 기본 폭 */
export function createTextBox(api: Api, x: number, y: number, width: number | null, height: number | null, style: EditorStyle, scale: number): Element | undefined {
  const fontSize = textPx(style, scale);
  const boxHeight = height ?? fontSize * 1.25 + 10;
  const [box] = convertToExcalidrawElements([
    {
      type: "rectangle",
      x,
      y: height === null ? y - boxHeight / 2 : y,
      width: width ?? Math.max(160 * scale, fontSize * 12),
      height: boxHeight,
      strokeColor: style.textBorder ?? "transparent",
      strokeWidth: Math.max(1, scale * 1.5),
      backgroundColor: style.textBackground ?? "transparent",
      fillStyle: "solid",
      roughness: 0,
      roundness: null,
      customData: { devnote: "textbox" },
    } as never,
  ]);
  if (box === undefined) return undefined;
  replaceElements(api, [box], true);
  return box;
}

/** 텍스트 도구로 막 끈 사각형을 텍스트 상자로 바꾼다 */
function asTextBox(element: Element, style: EditorStyle, scale: number): Element {
  return newElementWith(element, {
    strokeColor: style.textBorder ?? "transparent",
    strokeStyle: "solid",
    strokeWidth: Math.max(1, scale * 1.5),
    backgroundColor: style.textBackground ?? "transparent",
    roundness: style.rounded ? { type: 3 } : null,
    customData: { devnote: "textbox" },
  } as never);
}

function asEffect(element: Element, kind: "mosaic" | "blur" | "spotlight", style: EditorStyle, scale: number): Element {
  return newElementWith(element, {
    strokeColor: "transparent",
    strokeStyle: "solid",
    backgroundColor: EFFECT_BACKGROUND,
    customData: { devnote: kind, strength: effectStrength(kind, style, scale) },
  } as never);
}

/** 가리기 세기. 모자이크·블러는 원본 px(그림 배율만큼), 스포트라이트는 옅게 하는 정도(%) */
function effectStrength(kind: "mosaic" | "blur" | "spotlight", style: EditorStyle, scale: number): number {
  return kind === "spotlight" ? levelValue("spotlight", style.spotlight, 1) : levelValue(kind, style.effect, scale);
}

/** 그리기를 마친 새 요소에 도구의 뜻을 입힌다. 글상자를 새로 만들었으면 그 상자를 돌려준다 */
export function finishNewElements(api: Api, tool: ToolId, created: readonly Element[], style: EditorStyle, scale: number, straight = false): Element | undefined {
  const changed: Element[] = [];
  let textBox: Element | undefined;
  for (const element of created) {
    if (tool === "highlight" && element.type === "freedraw") changed.push(asHighlight(element, style, scale, straight));
    else if (tool === "pen" && element.type === "freedraw") changed.push(asPenStroke(element, style));
    else if ((tool === "mosaic" || tool === "blur" || tool === "spotlight") && element.type === "rectangle") changed.push(asEffect(element, tool, style, scale));
    else if (tool === "text" && element.type === "rectangle") {
      textBox = asTextBox(element, style, scale);
      changed.push(textBox);
    } else if ((tool === "arrow" || tool === "line") && element.type === "arrow") changed.push(asConnector(api, element, tool === "arrow" ? style.arrowKind : style.lineKind, tool, scale));
  }
  if (changed.length > 0) replaceElements(api, changed, false);
  const connectors = changed.filter((element) => connectorOf(element) !== null);
  if (connectors.length > 0) relayoutConnectors(api, new Set(connectors.map((element) => element.id)));
  return textBox;
}

/** 화살표·선 도구로 그린 것을 연결선으로. 선은 머리 없는 화살표에 "line" 역할이다. 두 끝은 누른 자리·뗀 자리의 연결점에 붙는다 */
function asConnector(api: Api, element: Element, kind: ConnectorKind, tool: "arrow" | "line", scale: number): Element {
  const [first, last] = [pointsOf(element)[0], pointsOf(element).at(-1)];
  const start = first === undefined ? null : siteAt(api, [element.x + first[0], element.y + first[1]], element.id);
  const endSite = last === undefined ? null : siteAt(api, [element.x + last[0], element.y + last[1]], element.id);
  // 한 도형의 같은 자리에서 떼면(짧게 누른 것) 끝은 붙이지 않는다
  const end = endSite !== null && start !== null && endSite.element.id === start.element.id && endSite.side === start.side && Math.abs(endSite.spot - start.spot) < 0.01 ? null : endSite;
  const gap = connectorGapOf(api);
  const customData = withConnector(tool === "line" ? { ...(element.customData ?? {}), devnote: "line" } : withScaledHead(element.customData, element.strokeWidth, scale), { kind, sides: [start?.side ?? null, end?.side ?? null], spots: [start?.spot ?? null, end?.spot ?? null], curve: [], bends: [] });
  return newElementWith(element, {
    customData,
    roundness: kind === "curved" ? { type: 2 } : null,
    elbowed: false,
    startBinding: start === null ? null : { elementId: start.element.id, focus: 0, gap },
    endBinding: end === null ? null : { elementId: end.element.id, focus: 0, gap },
  } as never);
}

/** 연결점을 찾는 거리(화면 픽셀) */
const SITE_REACH = 16;

/** 장면 점이 붙을 도형과 자리(설계서 5.7) */
export function siteAt(api: Api, point: Point, except: string | null): ShapeSite | null {
  const shapes = liveElements(api).filter((element) => element.id !== except && !isFrameElement(element) && isBindable(element));
  return pickSite(shapes, point, SITE_REACH / api.getAppState().zoom.value);
}

/** 고른 선의 연결선 종류를 바꾼다. 곡선은 휜 점을 비우고 앱이 다시 그린다 */
function withKind(element: Element, kind: ConnectorKind): Element {
  const data = connectorOf(element) ?? { kind, sides: [null, null] as const, spots: [null, null] as const, curve: [] };
  const points = (element as Element & { points: readonly Point[] }).points;
  const ends = points.length > 2 ? [points[0] as Point, points.at(-1) as Point] : points;
  return newElementWith(element, {
    customData: { ...withConnector(element.customData, { ...data, kind, curve: [], bends: [] }), drawnRoute: undefined },
    roundness: kind === "curved" ? { type: 2 } : null,
    elbowed: false,
    points: ends,
  } as never);
}

/**
 * 곡선·변을 정한 직선은 묶인 도형에 맞춰 앱이 길을 다시 그린다(꺾인 선은 엔진이 그린다). ids 를 주면 그 선만.
 * 직선이 가운데 점 끌기로 꺾였으면 두 끝만 남긴다(직선은 직선으로 남는다). 바뀐 것이 있으면 true
 */
export function relayoutConnectors(api: Api, ids?: ReadonlySet<string>, capture = false): boolean {
  const live = liveElements(api);
  const straightened = live.flatMap((element) => {
    const data = connectorOf(element);
    const points = (element as Element & { points?: readonly Point[] }).points ?? [];
    if (data?.kind !== "straight" || points.length <= 2 || hasDrawnRoute(element) || (ids !== undefined && !ids.has(element.id))) return [];
    return [refreshLinear(newElementWith(element, { points: [points[0] as Point, points.at(-1) as Point] } as never))];
  });
  const merged = live.map((element) => straightened.find((next) => next.id === element.id) ?? element);
  const laid = layoutConnectors(merged, connectorGapOf(api), ids);
  const changed = [...straightened.filter((element) => !laid.some((next) => next.id === element.id)), ...laid];
  if (changed.length === 0) return false;
  replaceElements(api, changed, capture);
  return true;
}

/** 곡선 점(사용자가 정한 굽이)을 고친다. 점 목록을 받아 비율로 저장하고 길을 다시 그린다 */
function setCurve(api: Api, id: string, next: (start: Point, end: Point, curve: readonly Point[]) => Point[], capture: boolean): void {
  const element = liveElements(api).find((candidate) => candidate.id === id);
  const data = element === undefined ? null : connectorOf(element);
  if (element === undefined || data === null || data.kind !== "curved") return;
  const points = (element as Element & { points: readonly Point[] }).points.map(([px, py]): Point => [element.x + px, element.y + py]);
  const start = points[0];
  const end = points.at(-1);
  if (start === undefined || end === undefined) return;
  const curve = next(start, end, data.curve as Point[]);
  const updated = newElementWith(element, { customData: withConnector(element.customData, { ...data, curve }) } as never);
  const live = liveElements(api).map((candidate) => (candidate.id === id ? updated : candidate));
  const laid = layoutConnectors(live, connectorGapOf(api), new Set([id]));
  replaceElements(api, laid.some((candidate) => candidate.id === id) ? laid : [updated, ...laid], capture);
}

/** 곡선 손잡이 하나를 장면 좌표 at 으로 옮긴다. 아직 정한 점이 없으면 가운데 손잡이가 첫 점이 된다 */
export function moveCurvePoint(api: Api, id: string, index: number, at: Point, capture: boolean): void {
  setCurve(api, id, (start, end, curve) => {
    const ratio = curveRatio(start, end, at) as Point;
    if (curve.length === 0) return [ratio];
    return curve.map((point, position) => (position === index ? ratio : point));
  }, capture);
}

/** 곡선에 점을 더한다(시작에서 가까운 순서로 둔다) */
export function addCurvePoint(api: Api, id: string, at: Point): void {
  setCurve(api, id, (start, end, curve) => {
    const ratio = curveRatio(start, end, at) as Point;
    const handles = curve.length === 0 ? [] : [...curve];
    return [...handles, ratio].sort((a, b) => a[0] - b[0]);
  }, true);
}

/** 곡선 점 하나를 지운다. 다 지우면 자동 휨으로 돌아간다 */
export function removeCurvePoint(api: Api, id: string, index: number): void {
  setCurve(api, id, (_start, _end, curve) => curve.filter((_point, position) => position !== index), true);
}

/** 두 번 누르기·Enter 로 안에 글자를 쓰는 개체: 표시용 도형(사각형·동그라미·마름모)과 연결선 */
export function takesLabel(element: Element): boolean {
  if (connectorOf(element) !== null) return true;
  return (element.type === "rectangle" || element.type === "ellipse" || element.type === "diamond") && roleOf(element) === null && !isFrameElement(element);
}

/**
 * 곡선의 한쪽 끝을 장면 좌표 at 으로 옮긴다. 끄는 동안은 도형에서 떼고, 놓을 때(capture) 그 자리의 도형에 붙인다.
 * 붙는 변은 자동이다
 */
export function moveConnectorEnd(api: Api, id: string, end: 0 | 1, at: Point, capture: boolean): void {
  const live = liveElements(api);
  const element = live.find((candidate) => candidate.id === id);
  const data = element === undefined ? null : connectorOf(element);
  if (element === undefined || data === null) return;
  const points = (element as Element & { points: readonly Point[] }).points.map(([px, py]): Point => [element.x + px, element.y + py]);
  const start = end === 0 ? at : (points[0] ?? at);
  const finish = end === 1 ? at : (points.at(-1) ?? at);
  const gap = connectorGapOf(api);
  const target = capture ? siteAt(api, at, id) : null;
  const binding = target === null ? null : { elementId: target.element.id, focus: 0, gap };
  const sides: [typeof data.sides[0], typeof data.sides[1]] = [...data.sides];
  const spots: [number | null, number | null] = [...data.spots];
  sides[end] = target?.side ?? null;
  spots[end] = target?.spot ?? null;
  const moved = newElementWith(element, {
    ...linearGeometry([start, finish]),
    customData: withConnector(element.customData, { ...data, sides, spots, bends: [] }),
    ...(end === 0 ? { startBinding: binding } : { endBinding: binding }),
  } as never);
  const next = live.map((candidate) => (candidate.id === id ? moved : candidate));
  const laid = layoutConnectors(next, gap, new Set([id]));
  replaceElements(api, laid.some((candidate) => candidate.id === id) ? laid : [moved, ...laid], capture);
}

/** at 에 있는 맨 위 도형(연결선을 붙일 수 있는 것). reach 만큼 바깥도 친다 */
/** 꺾인 선 마디 하나를 끈 자리로 옮긴다(세로 마디는 좌우, 가로 마디는 위아래). 다른 마디는 그대로다 */
export function moveElbowSegment(api: Api, id: string, index: number, at: Point, capture: boolean): void {
  const live = liveElements(api);
  const element = live.find((candidate) => candidate.id === id);
  const data = element === undefined ? null : connectorOf(element);
  if (element === undefined || data === null || data.kind !== "elbow") return;
  const points = pointsOf(element).map(([px, py]): Point => [element.x + px, element.y + py]);
  const start = points[0];
  const end = points.at(-1);
  const a = points[index];
  const b = points[index + 1];
  if (start === undefined || end === undefined || a === undefined || b === undefined) return;
  const axis = segmentAxis(a, b);
  const bends = data.bends.length === points.length - 1 ? [...data.bends] : points.slice(1).map(() => null);
  bends[index] = bendOf(start, end, axis, at[axis]);
  const updated = newElementWith(element, { customData: withConnector(element.customData, { ...data, bends }) } as never);
  const next = live.map((candidate) => (candidate.id === id ? updated : candidate));
  const laid = layoutConnectors(next, connectorGapOf(api), new Set([id]));
  replaceElements(api, laid.some((candidate) => candidate.id === id) ? laid : [updated, ...laid], capture);
}

/** 연결선 끝과 도형 사이 틈. 엔진이 묶을 때 쓰는 틈과 맞춘다 */
function connectorGapOf(api: Api): number {
  const base = api.getSceneElements().find((element) => element.id === BASE_ID);
  return 4 * Math.max(1, (base?.width ?? 720) / 720);
}

function pointsOf(element: Element): Point[] {
  return [...(element as Element & { points: readonly Point[] }).points];
}

/**
 * 형광펜: 그은 자취(펜 개체)를 굵기가 일정한 반투명 띠(선 개체)로 바꾼다. 그은 모양은 그대로 두고 겹친 점만 줄인다.
 * Shift 로 그었으면 수평·수직으로 곧게 편다. 같은 ID 를 써서 되돌리기 한 번에 사라진다
 */
function asHighlight(element: Element, style: EditorStyle, scale: number, straight: boolean): Element {
  const points = pointsOf(element);
  const path = straight ? straightStroke(points) : simplifyPoints(points, 0.5 * scale);
  const [line] = restoreElements(
    [
      {
        ...element,
        type: "line",
        points: path.length >= 2 ? path : [[0, 0], [1, 0]],
        strokeColor: style.highlightColor,
        strokeWidth: levelValue("highlightWidth", style.highlightWidth, scale),
        opacity: levelValue("highlightOpacity", style.highlightOpacity, 1),
        roundness: null,
        strokeStyle: "solid",
        backgroundColor: "transparent",
        version: element.version + 1,
        customData: { devnote: "highlight" },
      } as never,
    ],
    null,
  );
  return (line ?? element) as Element;
}

/** 점을 바꾼 선의 폭·높이를 다시 잰다 */
function refreshLinear(element: Element): Element {
  const [restored] = restoreElements([element], null);
  return (restored ?? element) as Element;
}

export function textBoxAt(elements: readonly Element[], x: number, y: number): Element | undefined {
  return [...elements].reverse().find((element) => roleOf(element) === "textbox" && x >= element.x && x <= element.x + element.width && y >= element.y && y <= element.y + element.height);
}

/** 펜: 손떨림 보정을 켰으면 다 그은 뒤 점만 살짝 고른다(굵기는 그리는 동안부터 일정하다. ImageEditor 의 고정 필압) */
function asPenStroke(element: Element, style: EditorStyle): Element {
  return style.smoothPen ? refreshLinear(newElementWith(element, { points: smoothPoints(pointsOf(element)) } as never)) : element;
}

/** 개체를 지운다(되돌리기 기록에 남기지 않는다) */
export function removeElements(api: Api, elements: readonly Element[]): void {
  if (elements.length > 0) replaceElements(api, elements.map((element) => newElementWith(element, { isDeleted: true })), false);
}

/** 글을 비운 채 마친 텍스트 상자는 지운다 */
export function removeEmptyTextBoxes(api: Api): void {
  const elements = liveElements(api);
  const empty = elements.filter((element) => roleOf(element) === "textbox" && (boundTextOf(elements, element)?.text ?? "").trim() === "");
  if (empty.length === 0) return;
  const emptyIds = new Set(empty.map((element) => element.id));
  const texts = elements.filter((element) => element.type === "text" && element.containerId !== null && emptyIds.has(element.containerId));
  replaceElements(api, [...empty, ...texts].map((element) => newElementWith(element, { isDeleted: true })), false);
}

/** 설정 패널이 다룰 종류 */
export type PanelKind = "shape" | "line" | "arrow" | "pen" | "highlight" | "text" | "counter" | "mosaic" | "blur" | "spotlight" | "picture";

export function kindOf(element: Element, elements: readonly Element[]): PanelKind | null {
  const role = roleOf(element);
  if (role === "counter") return "counter";
  if (role === "line") return "line";
  if (role === "mosaic" || role === "blur" || role === "spotlight") return role;
  if (role === "textbox") return "text";
  if (role === "highlight") return "highlight";
  switch (element.type) {
    case "rectangle":
    case "ellipse":
    case "diamond":
      return "shape";
    case "line":
      return "line";
    case "arrow":
      return "arrow";
    case "freedraw":
      return "pen";
    case "image":
      return "picture";
    case "text": {
      const container = element.containerId === null ? undefined : elements.find((candidate) => candidate.id === element.containerId);
      return container === undefined ? "text" : kindOf(container, elements);
    }
    default:
      return null;
  }
}

/** 고른 개체(상자 안 글은 상자로 친다) */
export function selectedElements(api: Api): Element[] {
  const ids = api.getAppState().selectedElementIds;
  const elements = liveElements(api);
  const picked = elements.filter((element) => ids[element.id] === true);
  const containers = new Set(picked.map((element) => (element.type === "text" && element.containerId !== null ? element.containerId : element.id)));
  return elements.filter((element) => containers.has(element.id));
}

/** 이 개체들을 고른다. 묶음(번호)은 묶음째 고른다 */
/**
 * 엔진의 선 고르기 상태(LinearElementEditor 의 초기값). 엔진은 이 상태가 있어야 점 둘인 선·화살표의 양 끝 손잡이를 그리고 끌게 한다.
 * 엔진이 이 클래스를 내보내지 않아 같은 값을 만든다(필드만 있는 클래스다). 엔진 판을 올리면 생성자와 맞는지 확인한다
 */
function linearSelection(element: Element): AppState["selectedLinearElement"] {
  return {
    elementId: element.id,
    selectedPointsIndices: null,
    pointerDownState: { prevSelectedPointsIndices: null, lastClickedPoint: -1, lastClickedIsEndPoint: false, origin: null, segmentMidpoint: { value: null, index: null, added: false } },
    isDragging: false,
    lastUncommittedPoint: null,
    pointerOffset: { x: 0, y: 0 },
    startBindingElement: "keep",
    endBindingElement: "keep",
    hoverPointIndex: -1,
    segmentMidPointHoveredCoords: null,
    elbowed: false,
  } as unknown as AppState["selectedLinearElement"];
}

export function selectElements(api: Api, ids: readonly string[]): void {
  const elements = liveElements(api).filter((element) => ids.includes(element.id));
  const groups = elements.map((element) => element.groupIds.at(-1)).filter((group): group is string => group !== undefined);
  const [single] = elements;
  api.updateScene({
    appState: {
      selectedElementIds: Object.fromEntries(elements.map((element) => [element.id, true])),
      selectedGroupIds: Object.fromEntries(groups.map((group) => [group, true])),
      selectedLinearElement: elements.length === 1 && single !== undefined && isLinearElement(single) ? linearSelection(single) : null,
    } as AppState,
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/** 고르기를 푼다. 고른 묶음·들어가 있던 묶음도 비워 묶음 점선이 남지 않는다 */
export function clearSelection(api: Api): void {
  api.updateScene({
    appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null, selectedLinearElement: null } as unknown as AppState,
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/** 크기 손잡이가 테두리 밖으로 나온 만큼(화면 px) */
const HANDLE_REACH = 16;

/** 화면의 이 자리가 고른 개체의 테두리 안(손잡이 포함)인가 */
function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitsSelection(api: Api, clientX: number, clientY: number): boolean {
  const picked = selectedElements(api);
  if (picked.length === 0) return false;
  const appState = api.getAppState();
  const { x, y } = viewportCoordsToSceneCoords({ clientX, clientY }, appState);
  const reach = HANDLE_REACH / appState.zoom.value;
  const [single] = picked;
  // 선·화살표 하나는 상자가 아니라 선 가까이만 친다. 긴 대각선의 상자 안 빈 곳은 새로 그리는 자리다
  if (picked.length === 1 && single !== undefined && isLinearElement(single) && single.angle === 0) {
    const near = reach + single.strokeWidth / 2;
    return single.points.some((point, index) => {
      const next = single.points[index + 1];
      if (next === undefined) return false;
      return distanceToSegment(x, y, single.x + point[0], single.y + point[1], single.x + next[0], single.y + next[1]) <= near;
    });
  }
  const [minX, minY, maxX, maxY] = getCommonBounds(picked);
  return x >= minX - reach && x <= maxX + reach && y >= minY - reach && y <= maxY + reach;
}

/** 고른 개체의 지금 모양을 스타일 값으로 읽는다(설정 패널이 보일 값) */
export function styleOf(element: Element, elements: readonly Element[], scale: number): Partial<EditorStyle> {
  const kind = kindOf(element, elements);
  const text = boundTextOf(elements, element) ?? (element.type === "text" ? element : undefined);
  switch (kind) {
    case "shape":
      return {
        color: element.strokeColor,
        width: levelOf("width", element.strokeWidth, scale),
        lineStyle: element.strokeStyle,
        fill: element.backgroundColor === "transparent" ? "none" : isTranslucent(element.backgroundColor) ? "translucent" : "solid",
        ...(element.backgroundColor === "transparent" ? {} : { fillColor: element.backgroundColor.slice(0, 7) }),
        ...(element.type === "ellipse" ? {} : { rounded: element.roundness !== null }),
        ...(text === undefined ? {} : { labelColor: text.strokeColor, textSize: Math.round(text.fontSize / scale), textAlign: text.textAlign as TextAlign, textVerticalAlign: text.verticalAlign as TextVerticalAlign }),
      };
    case "line": {
      const kind = connectorOf(element)?.kind;
      return { color: element.strokeColor, lineWidth: levelOf("width", element.strokeWidth, scale), lineStyle: element.strokeStyle, ...(kind === undefined ? {} : { lineKind: kind }), ...(text === undefined ? {} : { labelColor: text.strokeColor, textSize: Math.round(text.fontSize / scale) }) };
    }
    case "pen":
      return { color: element.strokeColor, penWidth: levelOf("width", element.strokeWidth * PEN_WIDTH_FACTOR, scale) };
    case "arrow": {
      const arrow = element as Element & { startArrowhead: string | null; endArrowhead: string | null };
      const kind = connectorOf(element)?.kind;
      return {
        color: element.strokeColor,
        arrowWidth: levelOf("width", element.strokeWidth, scale),
        lineStyle: element.strokeStyle,
        ...(kind === undefined ? {} : { arrowKind: kind }),
        ...(text === undefined ? {} : { labelColor: text.strokeColor, textSize: Math.round(text.fontSize / scale) }),
        arrowEnds: arrow.startArrowhead === null ? "end" : "both",
        arrowHead: arrow.endArrowhead === "circle" || arrow.startArrowhead === "circle" ? "circle" : arrow.endArrowhead === "triangle" || arrow.startArrowhead === "triangle" ? "triangle" : "arrow",
      };
    }
    case "highlight":
      // 띠(선 개체)는 굵기 그대로, 예전 형광펜(펜 개체)은 엔진 배율을 되돌린다
      return {
        highlightColor: element.strokeColor,
        highlightWidth: levelOf("highlightWidth", element.strokeWidth * (element.type === "freedraw" ? HIGHLIGHT_WIDTH_FACTOR : 1), scale),
        highlightOpacity: levelOf("highlightOpacity", element.opacity, 1),
      };
    case "text":
      return {
        ...(text === undefined ? {} : { color: text.strokeColor, textSize: Math.round(text.fontSize / scale), textAlign: text.textAlign as TextAlign, textVerticalAlign: text.verticalAlign as TextVerticalAlign }),
        ...(element.type === "text" ? {} : { textBackground: element.backgroundColor === "transparent" ? null : element.backgroundColor, textBorder: element.strokeColor === "transparent" ? null : element.strokeColor, rounded: element.roundness !== null }),
      };
    case "counter": {
      const circle = element.type === "ellipse" ? element : elements.find((candidate) => candidate.type === "ellipse" && counterGroupOf(candidate) !== undefined && counterGroupOf(candidate) === counterGroupOf(element));
      const label = circle === undefined ? undefined : counterLabelOf(elements, circle);
      return circle === undefined
        ? {}
        : {
            counterFill: circle.backgroundColor,
            counterBorder: circle.strokeColor === circle.backgroundColor ? null : circle.strokeColor,
            counterSize: levelOf("counterRadius", circle.width / 2, scale),
            ...(label === undefined ? {} : { counterText: label.strokeColor }),
          };
    }
    case "mosaic":
    case "blur": {
      const strength = (element.customData as { strength?: number } | undefined)?.strength ?? 12;
      return { effect: levelOf(kind, strength, scale) };
    }
    case "spotlight": {
      const strength = (element.customData as { strength?: number } | undefined)?.strength ?? 60;
      return { spotlight: levelOf("spotlight", strength, 1) };
    }
    default:
      return {};
  }
}

/** 선 글자의 크기를 바꾸고 글자 상자를 다시 잰다(엔진은 이 상자 크기로 선을 비운다). 가운데는 그대로 */
/** 도형·선 안 글자의 새 색: 글자 색을 고르면 그 색, 선 색을 바꾸면 선 색과 같던 글자만 따라간다 */
function labelColorOf(text: Element, owner: Element, patch: Partial<EditorStyle>, style: EditorStyle): string {
  if ("labelColor" in patch) return style.labelColor;
  if ("color" in patch && text.strokeColor === owner.strokeColor) return style.color;
  return text.strokeColor;
}

function resizedLineLabel(text: ExcalidrawTextElement, color: string, fontSize: number): ExcalidrawTextElement {
  // 선에 묶인 글은 restoreElements 로는 다시 재지 않아 묶이지 않은 같은 글로 잰다
  const [measured] = convertToExcalidrawElements([{ type: "text", x: 0, y: 0, text: text.originalText, fontSize, fontFamily: text.fontFamily, lineHeight: text.lineHeight } as never]);
  const width = measured?.width ?? text.width;
  const height = measured?.height ?? text.height;
  const centerX = text.x + text.width / 2;
  const centerY = text.y + text.height / 2;
  return newElementWith(text, { strokeColor: color, fontSize, width, height, x: centerX - width / 2, y: centerY - height / 2 } as never);
}

/** 바꾼 설정(patch)을 고른 개체에 입힌다. styleFor 는 그 개체에 입힐 전체 설정이다 */
export function applyStyle(api: Api, targets: readonly Element[], patch: Partial<EditorStyle>, styleFor: (element: Element) => EditorStyle, scale: number): void {
  const elements = liveElements(api);
  const changed: Element[] = [];
  const texts: Element[] = [];
  const lineLabels: Element[] = [];
  for (const element of targets) {
    const style = styleFor(element);
    const kind = kindOf(element, elements);
    const text = boundTextOf(elements, element);
    switch (kind) {
      case "shape": {
        const shape = newElementWith(element, {
          strokeColor: style.color,
          strokeWidth: levelValue("width", style.width, scale),
          strokeStyle: style.lineStyle,
          backgroundColor: fillOf(style),
          ...("rounded" in patch && element.type !== "ellipse" ? { roundness: style.rounded ? { type: element.type === "diamond" ? 2 : 3 } : null } : {}),
        } as never);
        // 도형 안 글자: 색·크기·정렬은 글자 칸에서 바꾼다
        if (text !== undefined && ("color" in patch || "labelColor" in patch || "textSize" in patch || "textAlign" in patch || "textVerticalAlign" in patch)) {
          const updated = newElementWith(text, { strokeColor: labelColorOf(text, element, patch, style), fontSize: textPx(style, scale), textAlign: style.textAlign, verticalAlign: style.textVerticalAlign } as never) as ExcalidrawTextElement;
          const fitted = fitBoundText(shape, updated);
          changed.push(fitted.container);
          texts.push(fitted.text);
        } else changed.push(shape);
        break;
      }
      case "line": {
        const line = newElementWith(element, { strokeColor: style.color, strokeWidth: levelValue("width", style.lineWidth, scale), strokeStyle: style.lineStyle } as never);
        changed.push("lineKind" in patch && element.type === "arrow" ? withKind(line, style.lineKind) : line);
        if (text !== undefined && ("color" in patch || "labelColor" in patch || "textSize" in patch)) lineLabels.push(resizedLineLabel(text, labelColorOf(text, element, patch, style), textPx(style, scale)));
        break;
      }
      case "pen":
        changed.push(newElementWith(element, { strokeColor: style.color, strokeWidth: levelValue("width", style.penWidth, scale) / PEN_WIDTH_FACTOR } as never));
        break;
      case "arrow": {
        const strokeWidth = levelValue("width", style.arrowWidth, scale);
        const arrow = newElementWith(element, {
          strokeColor: style.color,
          strokeWidth,
          strokeStyle: style.lineStyle,
          startArrowhead: style.arrowEnds === "both" ? style.arrowHead : null,
          endArrowhead: style.arrowHead,
          // 예전 화살표의 머리는 굵기나 머리를 다시 고를 때부터 선 굵기를 따른다
          ...("arrowWidth" in patch || "arrowEnds" in patch || "arrowHead" in patch ? { customData: withScaledHead(element.customData, strokeWidth, scale) } : {}),
        } as never);
        changed.push("arrowKind" in patch ? withKind(arrow, style.arrowKind) : arrow);
        if (text !== undefined && ("color" in patch || "labelColor" in patch || "textSize" in patch)) lineLabels.push(resizedLineLabel(text, labelColorOf(text, element, patch, style), textPx(style, scale)));
        break;
      }
      case "highlight":
        changed.push(
          newElementWith(element, {
            strokeColor: style.highlightColor,
            strokeWidth: levelValue("highlightWidth", style.highlightWidth, scale) / (element.type === "freedraw" ? HIGHLIGHT_WIDTH_FACTOR : 1),
            opacity: levelValue("highlightOpacity", style.highlightOpacity, 1),
          } as never),
        );
        break;
      case "text": {
        const container =
          element.type === "text"
            ? undefined
            : newElementWith(element, { backgroundColor: style.textBackground ?? "transparent", strokeColor: style.textBorder ?? "transparent", strokeStyle: "solid", ...("rounded" in patch ? { roundness: style.rounded ? { type: 3 } : null } : {}) } as never);
        const target = text ?? element;
        if (target.type === "text" && ("color" in patch || "textSize" in patch || "textAlign" in patch || "textVerticalAlign" in patch)) {
          const updated = newElementWith(target, { strokeColor: style.color, fontSize: textPx(style, scale), textAlign: style.textAlign, verticalAlign: style.textVerticalAlign } as never) as ExcalidrawTextElement;
          if (container === undefined) texts.push(updated);
          else {
            const fitted = fitBoundText(container, updated);
            changed.push(fitted.container);
            texts.push(fitted.text);
          }
        } else if (container !== undefined) changed.push(container);
        break;
      }
      case "counter": {
        if (element.type !== "ellipse") break;
        const radius = levelValue("counterRadius", style.counterSize, scale);
        const centerX = element.x + element.width / 2;
        const centerY = element.y + element.height / 2;
        const circle = newElementWith(element, { ...counterCircleStyle(style.counterFill, style.counterBorder, radius), x: centerX - radius, y: centerY - radius, width: radius * 2, height: radius * 2 } as never);
        changed.push(circle);
        const label = counterLabelOf(elements, element);
        if (label !== undefined) {
          const [measured] = restoreElements([newElementWith(label, { strokeColor: style.counterText, fontSize: radius * 1.1 } as never)], null, { refreshDimensions: true });
          if (measured !== undefined) changed.push(centered(measured as ExcalidrawTextElement, circle));
        }
        break;
      }
      case "mosaic":
      case "blur":
        changed.push(newElementWith(element, { customData: { devnote: kind, strength: levelValue(kind, style.effect, scale) } } as never));
        break;
      case "spotlight":
        // 스포트라이트 바깥은 하나의 영역이라 정도를 모든 스포트라이트에 같이 입힌다
        for (const light of elements.filter((candidate) => roleOf(candidate) === "spotlight" && !changed.some((done) => done.id === candidate.id))) {
          changed.push(newElementWith(light, { customData: { devnote: "spotlight", strength: effectStrength("spotlight", style, scale) } } as never));
        }
        break;
      default:
        break;
    }
  }
  // 글자 크기가 바뀌면 글자 칸 크기를 다시 잰다. 상자가 작으면 키운다
  const measured = texts.length === 0 ? [] : restoreElements(texts, null, { refreshDimensions: true });
  const grown = changed.map((element) => {
    const label = measured.find((text) => text.type === "text" && text.containerId === element.id);
    if (label === undefined || kindOf(element, elements) !== "text") return element;
    const needed = label.height + 10;
    return needed > element.height ? newElementWith(element, { height: needed }) : element;
  });
  replaceElements(api, [...grown, ...measured, ...lineLabels], true);
  // 종류·글자 크기가 바뀐 연결선은 길과 글자 자리를 다시 잡는다(꺾인 선도 엔진이 다시 그리기 전까지 앱이 잡아 둔다)
  const ids = new Set(grown.filter((element) => connectorOf(element) !== null).map((element) => element.id));
  if (ids.size > 0 && ("arrowKind" in patch || "lineKind" in patch || "textSize" in patch)) {
    const laid = layoutConnectors(liveElements(api), connectorGapOf(api), ids);
    if (laid.length > 0) replaceElements(api, laid, false);
  }
}

/**
 * 고른 도형·연결선 안에 글을 쓰기 시작하고 친 글자를 넣는다(캔버스, 설계서 5.7). 있던 글은 친 글자로 바뀐다(PPT·draw.io 처럼).
 * 엔진은 고른 도형에서 Enter 를 받으면 안 글쓰기를 연다. 열리면 typed() 로 그사이 친 글자까지 읽어 넣고 done 을 부른다
 */
export function typeIntoLabel(api: Api, host: HTMLElement, typed: () => string, done: () => void): void {
  sendKey(host, { key: "Enter", code: "Enter" });
  let frames = 0;
  const insert = (): void => {
    const editor = host.querySelector<HTMLTextAreaElement>("textarea.excalidraw-wysiwyg");
    if (editor === null || api.getAppState().editingTextElement === null) {
      frames += 1;
      if (frames < LABEL_OPEN_FRAMES) requestAnimationFrame(insert);
      else done();
      return;
    }
    editor.focus();
    editor.select();
    // 엔진은 입력 이벤트로 글을 읽는다. execCommand 는 입력 이벤트를 내고 되돌리기에도 남는다
    document.execCommand("insertText", false, typed());
    done();
  };
  requestAnimationFrame(insert);
}

/** 글쓰기가 열리기를 기다리는 최대 프레임 수 */
const LABEL_OPEN_FRAMES = 30;

/** 엔진에 키를 보낸다(되돌리기·확대처럼 엔진만 가진 동작) */
export function sendKey(host: HTMLElement, init: KeyboardEventInit): void {
  const target = interactiveCanvas(host) ?? host;
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
}

/** 키 입력을 엔진 틀로 돌려놓는다. 엔진은 자기 틀 안에서 오는 키(Ctrl+Z 등)만 읽는다 */
export function focusEngine(host: HTMLElement): void {
  (host.querySelector<HTMLElement>(".excalidraw-container") ?? host).focus();
}

/** Ctrl(macOS 는 Cmd)을 누른 채의 키를 엔진에 보낸다. 엔진은 macOS 에서 Cmd 만 단축키로 읽는다 */
export function sendModKey(host: HTMLElement, init: KeyboardEventInit): void {
  sendKey(host, { ...init, ...(IS_MAC ? { metaKey: true } : { ctrlKey: true }) });
}

/**
 * 원본 이미지를 화면 90% 안에 맞춘다. 작은 캡처를 억지로 키우지 않는다(100% 까지만).
 * 엔진 좌표: 화면 = (장면 + scroll) × zoom
 */
export function fitToStage(api: Api, area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, maxZoom = 1): void {
  const { width: viewWidth, height: viewHeight } = api.getAppState();
  const zoom = Math.max(0.1, Math.min(maxZoom, (viewWidth * 0.9) / area.width, (viewHeight * 0.9) / area.height));
  api.updateScene({
    appState: {
      zoom: { value: zoom as AppState["zoom"]["value"] },
      scrollX: (viewWidth / zoom - area.width) / 2 - area.x,
      scrollY: (viewHeight / zoom - area.height) / 2 - area.y,
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}
