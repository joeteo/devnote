import { FIGURE_WIDTH_MAX, FIGURE_WIDTH_MIN } from "@shared/schema/index.js";
import { editorText } from "./messages/index.js";

/**
 * 이미지·다이어그램의 크기 손잡이. 고른 블록의 네 모서리를 끌면 비율을 지킨 채 폭이 바뀐다.
 * 폭은 본문 폭 대비 %(figure[data-width])로 저장한다. 블록이 가운데라 양쪽이 함께 움직인다.
 */

export interface ResizeTarget {
  /** 블록 전체(figure). 본문 폭을 재고 끄는 동안 is-resizing 이 붙는다 */
  readonly figure: HTMLElement;
  /** 크기를 받는 틀. 손잡이와 폭 표시가 여기 붙는다 */
  readonly frame: HTMLElement;
  /** 크기를 지웠을 때 틀의 폭(px). 본문보다 크면 본문 폭 */
  readonly originalWidth: (available: number) => number;
  /** 지금 저장된 폭(%) */
  readonly displayWidth: () => number | null;
  /** 끝낸 폭(%)을 저장한다. null 은 원래 크기 */
  readonly commit: (width: number | null) => void;
}

const RESIZE_CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
/** 끄는 폭이 원래 크기에서 이만큼 안쪽이면 원래 크기에 붙는다 */
const ORIGINAL_SNAP_PX = 6;

/** 표시 폭(본문 폭 대비 %). 범위 밖이면 원래 크기 */
export function displayWidthOf(value: unknown): number | null {
  const width = Number(value);
  return Number.isInteger(width) && width >= FIGURE_WIDTH_MIN && width <= FIGURE_WIDTH_MAX ? width : null;
}

export function setDisplayWidth(figure: HTMLElement, width: number | null): void {
  if (width === null) {
    figure.removeAttribute("data-width");
    figure.style.removeProperty("--figure-width");
  } else {
    figure.setAttribute("data-width", String(width));
    figure.style.setProperty("--figure-width", `${width}%`);
  }
}

/** 틀에 네 모서리 손잡이와 폭 표시를 붙인다. 손잡이는 CSS 로 고른 블록에서만 보인다. */
export function addResizeHandles(target: ResizeTarget): void {
  const { figure, frame } = target;
  const badge = document.createElement("span");
  badge.className = "figure-size-badge";
  frame.append(badge);

  const startResize = (event: MouseEvent, outward: 1 | -1): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const available = figure.clientWidth;
    // 원래 크기보다 작은 것도 본문 폭까지 키울 수 있다
    const largest = Math.max(1, available);
    const original = Math.max(1, Math.min(available, target.originalWidth(available)));
    const smallest = Math.min(original, (available * FIGURE_WIDTH_MIN) / 100);
    const startWidth = frame.getBoundingClientRect().width;
    const startX = event.clientX;
    let chosen = target.displayWidth();
    figure.classList.add("is-resizing");
    const onMove = (move: MouseEvent): void => {
      const dragged = Math.min(largest, Math.max(smallest, startWidth + outward * 2 * (move.clientX - startX)));
      // 원래 크기 근처에서는 원래 크기에 붙고 크기를 지운다
      const width = Math.abs(dragged - original) <= ORIGINAL_SNAP_PX ? original : dragged;
      const percent = Math.round((width / available) * 100);
      chosen = width === original ? null : Math.min(FIGURE_WIDTH_MAX, Math.max(FIGURE_WIDTH_MIN, percent));
      frame.style.width = `${width}px`;
      badge.textContent = `${chosen ?? Math.round((original / available) * 100)}%`;
    };
    const onUp = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      figure.classList.remove("is-resizing");
      frame.style.width = "";
      target.commit(chosen);
    };
    badge.textContent = `${Math.round((startWidth / available) * 100)}%`;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  for (const corner of RESIZE_CORNERS) {
    const handle = document.createElement("span");
    handle.className = `figure-resize-handle ${corner}`;
    handle.title = editorText().resizeHandle;
    handle.addEventListener("mousedown", (event) => startResize(event, corner.endsWith("right") ? 1 : -1));
    handle.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      target.commit(null);
    });
    frame.append(handle);
  }
}

/** 손잡이를 끄는 동안 편집기가 끌어 옮기기·고르기를 하지 않게 NodeView.stopEvent 에서 쓴다 */
export function isResizeHandleEvent(event: Event): boolean {
  return event.target instanceof Element && event.target.closest(".figure-resize-handle") !== null;
}
