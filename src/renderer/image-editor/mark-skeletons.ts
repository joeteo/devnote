import type { SceneSize } from "@shared/scene/index.js";
import { DEFAULT_HIGHLIGHT_OPACITY, withScaledHead, type Mark, type MarkPoint, type PathMark } from "@shared/scene/marks.js";
import { counterSkeletons } from "./counter-shape.js";
import { EFFECT_BACKGROUND } from "./migrate-v1.js";
import { DEFAULT_STYLE, levelValue, textPx, translucent } from "./style.js";
import { imageScale } from "@shared/scene/mark-units.js";

/**
 * AI 가 준 표시(marks.ts)를 엔진 요소 뼈대로 바꾼다. 편집기 도구가 그리는 것과 같은 모양·역할(customData)이라
 * 앱 이미지 편집기에서 사용자가 그린 것처럼 고를 수 있다. 빠진 스타일은 편집기 기본값을 그림 크기에 맞춰 쓴다.
 * 엔진 없이 도는 순수 변환이다. 글자 재기와 상자 높이 맞추기는 mark-edits 가 엔진으로 한다.
 */

export type Skeleton = Readonly<Record<string, unknown>> & { readonly type: string };

const SANS = 2;
const COMMON = { roughness: 0, fillStyle: "solid", opacity: 100 } as const;
/** 형광펜 불투명도(0~100). 편집기 도구와 저장된 형광 표시가 함께 쓴다 */
/** 편집기 화살표·선은 곧게 그려지고 가운데 점을 끌면 휜다(엔진의 round 화살표) */
const ROUND = { type: 2 } as const;
/** 상자 안 글의 여백(엔진과 같다) */
export const BOUND_TEXT_PADDING = 5;
/** 둥근 모서리(엔진: 사각형은 크기에 맞춘 반지름, 마름모는 비례 반지름) */
const ROUNDED_RECT = { type: 3 } as const;
const ROUNDED_DIAMOND = { type: 2 } as const;

/** 도형·선 안 글자 뼈대. 색을 빼면 선 색을 쓴다 */
function labelOf(mark: { readonly label?: string; readonly size?: number; readonly text_color?: string; readonly color?: string; readonly align?: string; readonly valign?: string }, scale: number): Record<string, unknown> | undefined {
  if (mark.label === undefined) return undefined;
  return {
    text: mark.label,
    fontSize: mark.size ?? textPx(DEFAULT_STYLE, scale),
    fontFamily: SANS,
    strokeColor: mark.text_color ?? mark.color ?? DEFAULT_STYLE.color,
    textAlign: mark.align ?? DEFAULT_STYLE.textAlign,
    verticalAlign: mark.valign ?? DEFAULT_STYLE.textVerticalAlign,
  };
}

/** 연결선으로 그릴 선인가(종류·묶인 끝·글자 중 하나라도 있으면). 아니면 예전처럼 휘게 할 수 있는 선이다 */
export function isConnectorMark(mark: Mark): boolean {
  return (mark.type === "arrow" || mark.type === "line") && (mark.kind !== undefined || mark.start !== undefined || mark.end !== undefined || mark.label !== undefined);
}

/** 연결선 뼈대. 묶인 끝(startBinding·endBinding)과 경로는 mark-edits 가 모든 표시를 만든 뒤 넣는다 */
function connectorSkeleton(mark: PathMark, scale: number): Skeleton {
  const kind = mark.kind ?? "straight";
  const head = mark.head ?? DEFAULT_STYLE.arrowHead;
  const isArrow = mark.type === "arrow";
  const label = labelOf({ ...mark, align: "center", valign: "middle" }, scale);
  const curve = kind === "curved" && mark.bend !== undefined ? [[0.5, mark.bend]] : [];
  const strokeWidth = mark.width ?? levelValue("width", isArrow ? DEFAULT_STYLE.arrowWidth : DEFAULT_STYLE.lineWidth, scale);
  return {
    ...COMMON,
    type: "arrow",
    ...linear("arrow", mark.points),
    strokeColor: mark.color ?? DEFAULT_STYLE.color,
    strokeWidth,
    strokeStyle: mark.line ?? DEFAULT_STYLE.lineStyle,
    roundness: kind === "curved" ? ROUND : null,
    elbowed: false,
    startArrowhead: isArrow && mark.both_ends === true ? head : null,
    endArrowhead: isArrow ? head : null,
    customData: {
      ...(isArrow ? withScaledHead(undefined, strokeWidth, scale) : { devnote: "line" }),
      connector: kind,
      sides: [mark.start?.side ?? null, mark.end?.side ?? null],
      spots: [mark.start?.at ?? null, mark.end?.at ?? null],
      curve,
      // 점을 준 직선은 그 길 그대로 둔다(편집기가 두 끝으로 펴지 않는다)
      ...(kind === "straight" && mark.points.length > 2 ? { drawnRoute: true } : {}),
    },
    ...(label === undefined ? {} : { label }),
  };
}

function fillColorOf(mark: { readonly fill?: string; readonly fill_color?: string; readonly color?: string }): string {
  const color = mark.fill_color ?? mark.color ?? DEFAULT_STYLE.fillColor;
  if (mark.fill === "translucent") return translucent(color);
  return mark.fill === "solid" ? color : "transparent";
}

function linear(type: "arrow" | "line", points: readonly MarkPoint[]): { x: number; y: number; points: [number, number][] } {
  const [first] = points;
  const [x, y] = first ?? [0, 0];
  return { x, y, points: points.map(([px, py]) => [px - x, py - y]) };
}

/**
 * 형광 띠: 굵기가 상자 높이(세로로 길면 폭)인 반투명 선. 선 끝이 둥글게 굵기의 절반만큼 나가므로 그만큼 안쪽에서 긋는다
 */
export function highlightBand(x: number, y: number, w: number, h: number): { band: number; points: [MarkPoint, MarkPoint] } {
  if (w >= h) {
    const middle = y + h / 2;
    const inset = Math.min(h / 2, (w - 1) / 2);
    return { band: h, points: [[x + inset, middle], [x + w - inset, middle]] };
  }
  const middle = x + w / 2;
  const inset = Math.min(w / 2, (h - 1) / 2);
  return { band: w, points: [[middle, y + inset], [middle, y + h - inset]] };
}

/** 표시 하나의 뼈대. counterValue 는 번호를 빼고 줬을 때 쓸 번호, group 은 번호 묶음 ID */
export function markSkeletons(mark: Mark, base: SceneSize, counterValue: number, group: string, noteWidth: number): Skeleton[] {
  const scale = imageScale(base, noteWidth);
  switch (mark.type) {
    case "rect":
    case "ellipse":
    case "diamond": {
      const label = labelOf(mark, scale);
      return [{
        ...COMMON,
        type: mark.type === "rect" ? "rectangle" : mark.type,
        x: mark.x,
        y: mark.y,
        width: mark.w,
        height: mark.h,
        strokeColor: mark.color ?? DEFAULT_STYLE.color,
        strokeWidth: mark.width ?? levelValue("width", DEFAULT_STYLE.width, scale),
        strokeStyle: mark.line ?? DEFAULT_STYLE.lineStyle,
        backgroundColor: fillColorOf(mark),
        roundness: mark.rounded === true && mark.type !== "ellipse" ? (mark.type === "rect" ? ROUNDED_RECT : ROUNDED_DIAMOND) : null,
        ...(label === undefined ? {} : { label }),
      }];
    }
    case "arrow": {
      if (isConnectorMark(mark)) return [connectorSkeleton(mark, scale)];
      const head = mark.head ?? DEFAULT_STYLE.arrowHead;
      const strokeWidth = mark.width ?? levelValue("width", DEFAULT_STYLE.arrowWidth, scale);
      return [{
        ...COMMON,
        type: "arrow",
        ...linear("arrow", mark.points),
        strokeColor: mark.color ?? DEFAULT_STYLE.color,
        strokeWidth,
        strokeStyle: mark.line ?? DEFAULT_STYLE.lineStyle,
        roundness: ROUND,
        startArrowhead: mark.both_ends === true ? head : null,
        endArrowhead: head,
        customData: withScaledHead(undefined, strokeWidth, scale),
      }];
    }
    case "line":
      if (isConnectorMark(mark)) return [connectorSkeleton(mark, scale)];
      return [{
        ...COMMON,
        type: "line",
        ...linear("line", mark.points),
        strokeColor: mark.color ?? DEFAULT_STYLE.color,
        strokeWidth: mark.width ?? levelValue("width", DEFAULT_STYLE.lineWidth, scale),
        strokeStyle: mark.line ?? DEFAULT_STYLE.lineStyle,
        roundness: ROUND,
        startArrowhead: null,
        endArrowhead: null,
      }];
    case "highlight": {
      const { band, points } = highlightBand(mark.x, mark.y, mark.w, mark.h);
      return [{
        ...COMMON,
        type: "line",
        ...linear("line", points),
        strokeColor: mark.color ?? DEFAULT_STYLE.highlightColor,
        strokeWidth: band,
        strokeStyle: "solid",
        opacity: mark.opacity ?? DEFAULT_HIGHLIGHT_OPACITY,
        roundness: null,
        backgroundColor: "transparent",
        startArrowhead: null,
        endArrowhead: null,
        customData: { devnote: "highlight" },
      }];
    }
    case "text": {
      const fontSize = mark.size ?? textPx(DEFAULT_STYLE, scale);
      return [{
        ...COMMON,
        type: "rectangle",
        x: mark.x,
        y: mark.y,
        // 폭이 없으면 mark-edits 가 글을 잰 뒤 맞춘다. 높이는 글이 들어가게 늘린다
        width: mark.w ?? fontSize * 12,
        height: mark.h ?? fontSize * 1.25 + BOUND_TEXT_PADDING * 2,
        strokeColor: mark.border ?? "transparent",
        strokeWidth: Math.max(1, scale * 1.5),
        strokeStyle: "solid",
        backgroundColor: mark.background ?? "transparent",
        roundness: mark.rounded === true ? ROUNDED_RECT : null,
        customData: { devnote: "textbox" },
        label: { text: mark.text, fontSize, fontFamily: SANS, strokeColor: mark.color ?? DEFAULT_STYLE.color, textAlign: mark.align ?? DEFAULT_STYLE.textAlign, verticalAlign: mark.valign ?? DEFAULT_STYLE.textVerticalAlign },
      }];
    }
    case "counter": {
      const radius = mark.size ?? levelValue("counterRadius", DEFAULT_STYLE.counterSize, scale);
      return counterSkeletons(mark.x, mark.y, radius, mark.number ?? counterValue, mark.color ?? DEFAULT_STYLE.counterFill, mark.text_color ?? DEFAULT_STYLE.counterText, group, DEFAULT_STYLE.counterBorder) as Skeleton[];
    }
    case "mosaic":
    case "blur":
    case "spotlight":
      return [{
        ...COMMON,
        type: "rectangle",
        x: mark.x,
        y: mark.y,
        width: mark.w,
        height: mark.h,
        strokeColor: "transparent",
        strokeWidth: 1,
        strokeStyle: "solid",
        backgroundColor: EFFECT_BACKGROUND,
        roundness: null,
        customData: { devnote: mark.type, strength: mark.type === "spotlight" ? (mark.fade ?? levelValue("spotlight", DEFAULT_STYLE.spotlight, 1)) : (mark.strength ?? levelValue(mark.type, DEFAULT_STYLE.effect, scale)) },
      }];
    case "picture": {
      // 그림 파일은 표시를 입히기 전에 그림 ID 로 바뀌어 있어야 한다(marks-job)
      if (mark.picture === undefined || mark.natural === undefined) throw new Error("picture file wasn't read");
      const [, , cropWidth, cropHeight] = mark.crop ?? [0, 0, mark.natural[0], mark.natural[1]];
      const width = mark.w ?? (mark.h === undefined ? cropWidth : (mark.h * cropWidth) / cropHeight);
      const height = mark.h ?? (width * cropHeight) / cropWidth;
      return [{ type: "image", x: mark.x, y: mark.y, width, height, fileId: mark.picture, status: "saved" }];
    }
  }
}
