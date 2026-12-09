/** 양옆 패널의 폭과 오른쪽 패널 접힘. 이 PC 의 화면 취향이라 브라우저 저장소에 둔다 */

export interface PanelWidthRule {
  readonly key: string;
  readonly initial: number;
  readonly min: number;
  readonly max: number;
}

export const LEFT_PANEL: PanelWidthRule = { key: "devnote.leftPanelWidth", initial: 260, min: 200, max: 520 };
export const RIGHT_PANEL: PanelWidthRule = { key: "devnote.rightPanelWidth", initial: 248, min: 200, max: 480 };
/** 양옆을 넓혀도 본문 칸은 이만큼 남긴다 */
export const MIN_CENTER_WIDTH = 400;
const RIGHT_OPEN_KEY = "devnote.rightPanelOpen";

/** 패널 범위 안으로, 그리고 본문 칸이 room 보다 좁아지지 않게 자른다 */
export function clampPanelWidth(rule: PanelWidthRule, width: number, room = Number.POSITIVE_INFINITY): number {
  return Math.round(Math.max(rule.min, Math.min(rule.max, room, width)));
}

export function loadPanelWidth(rule: PanelWidthRule): number {
  const saved = Number(localStorage.getItem(rule.key));
  return Number.isFinite(saved) && saved > 0 ? clampPanelWidth(rule, saved) : rule.initial;
}

export function savePanelWidth(rule: PanelWidthRule, width: number): void {
  localStorage.setItem(rule.key, String(width));
}

export function loadRightPanelOpen(): boolean {
  return localStorage.getItem(RIGHT_OPEN_KEY) !== "false";
}

export function saveRightPanelOpen(open: boolean): void {
  localStorage.setItem(RIGHT_OPEN_KEY, String(open));
}
