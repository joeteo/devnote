/** 편집기 위에 뜨는 막대(칸 서식·고른 글 서식)의 자리 */

/** 막대와 고른 영역 사이 */
const FLOATING_BAR_GAP = 6;
/** editor.css .floating-bar 높이와 같다 */
const FLOATING_BAR_HEIGHT = 32;

/** 고른 영역(시트 기준)과 그 위에 보이는 여유 */
export interface FloatingBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly roomAbove: number;
}

export function scrollParentOf(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}

/** 화면 좌표의 영역을 시트 기준으로 바꾼다 */
export function boxInSheet(rect: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }, sheet: HTMLElement, viewport: HTMLElement | null): FloatingBox {
  const sheetRect = sheet.getBoundingClientRect();
  const visibleTop = viewport === null ? 0 : viewport.getBoundingClientRect().top;
  return { left: rect.left - sheetRect.left, right: rect.right - sheetRect.left, top: rect.top - sheetRect.top, bottom: rect.bottom - sheetRect.top, roomAbove: rect.top - visibleTop };
}

/** 영역 위에 둘 막대의 top. 위에 자리가 없으면 아래 */
export function floatingBarTop(box: FloatingBox): number {
  return box.roomAbove < FLOATING_BAR_HEIGHT + FLOATING_BAR_GAP ? box.bottom + FLOATING_BAR_GAP : box.top - FLOATING_BAR_GAP - FLOATING_BAR_HEIGHT;
}

/** 막대를 영역 가운데에 두고 시트 양옆 밖으로 나가지 않게 한다 */
export function centerFloatingBar(bar: HTMLElement, sheet: HTMLElement, box: FloatingBox): void {
  const centered = (box.left + box.right - bar.offsetWidth) / 2;
  bar.style.left = `${Math.max(0, Math.min(centered, sheet.clientWidth - bar.offsetWidth))}px`;
}
