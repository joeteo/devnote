import type { SceneSize } from "./index.js";
import type { MarkEdits } from "./marks.js";

/** 표시 형식에서 노트에 보이는 px 로 주고받는 칸(선 굵기·글자 크기·동그라미 반지름·가리기 세기). 자리·크기는 그림 px 다 */
const LOOK_KEYS = ["width", "size", "strength"] as const;

/** 원본 폭이 노트 폭보다 넓을 때 노트에서 줄어 보이는 비율의 역수. 노트 폭 이하면 1. 노트 폭은 noteWidthOf(노트 방향) */
export function imageScale(base: SceneSize, noteWidth: number): number {
  return Math.max(1, base.w / noteWidth);
}

/** 얇은 선(0.75px)을 가릴 수 있게 굵기만 소수 둘째 자리까지 보인다 */
function roundedLook(key: (typeof LOOK_KEYS)[number], value: number): number {
  const digits = key === "width" ? 100 : 10;
  return Math.round(value * digits) / digits;
}

function withLooksScaled<T extends object>(item: T, factor: number, round: boolean): T {
  const record = item as Record<string, unknown>;
  if (!LOOK_KEYS.some((key) => typeof record[key] === "number")) return item;
  const copy: Record<string, unknown> = { ...record };
  for (const key of LOOK_KEYS) {
    const value = copy[key];
    if (typeof value === "number") copy[key] = round ? roundedLook(key, value * factor) : value * factor;
  }
  return copy as T;
}

/** AI 가 준 표시 고치기(노트 px)를 그림 px 로 바꾼다 */
export function editsInImagePx(edits: MarkEdits, base: SceneSize, noteWidth: number): MarkEdits {
  const scale = imageScale(base, noteWidth);
  if (scale === 1) return edits;
  return { ...edits, add: edits.add.map((mark) => withLooksScaled(mark, scale, false)), update: edits.update.map((patch) => withLooksScaled(patch, scale, false)) };
}

/** 표시 보기(그림 px)를 AI 에게 보일 노트 px 로 바꾼다 */
export function viewsInNotePx<T extends object>(views: readonly T[], base: SceneSize, noteWidth: number): T[] {
  const scale = imageScale(base, noteWidth);
  return scale === 1 ? [...views] : views.map((view) => withLooksScaled(view, 1 / scale, true));
}
