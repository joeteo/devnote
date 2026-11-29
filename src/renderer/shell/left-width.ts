/** 왼쪽 패널 폭. 이 PC 의 화면 취향이라 브라우저 저장소에 둔다 */
const KEY = "devnote.leftPanelWidth";
export const DEFAULT_LEFT_WIDTH = 260;
export const MIN_LEFT_WIDTH = 200;
export const MAX_LEFT_WIDTH = 520;

export function clampLeftWidth(width: number): number {
  return Math.round(Math.min(MAX_LEFT_WIDTH, Math.max(MIN_LEFT_WIDTH, width)));
}

export function loadLeftWidth(): number {
  const saved = Number(localStorage.getItem(KEY));
  return Number.isFinite(saved) && saved > 0 ? clampLeftWidth(saved) : DEFAULT_LEFT_WIDTH;
}

export function saveLeftWidth(width: number): void {
  localStorage.setItem(KEY, String(width));
}
