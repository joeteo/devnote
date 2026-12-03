import type { MermaidCanvasView } from "@visimer/dom";

/** Visimer 캔버스 보기 중 생명선 + 메뉴를 닫는 동작. 공개 형식에는 없지만 Visimer 가 메뉴 항목을 누를 때 쓰는 것이다 */
interface LifelineUi {
  clearLifelineUi?: () => void;
}

/**
 * 시퀀스 생명선 + 를 눌러 연 메뉴는 Visimer 에서 바깥을 눌러도 닫히지 않는다. 메뉴·+ 밖을 누르면 닫는다.
 * 멈추는 함수를 돌려준다.
 */
export function closePlusMenuOnOutsideClick(canvas: HTMLElement, view: MermaidCanvasView): () => void {
  const onPointerDown = (event: PointerEvent): void => {
    if (canvas.querySelector(".mw-plus-menu") === null) return;
    if (event.target instanceof Element && event.target.closest(".mw-plus-menu, .mw-lifeline-plus") !== null) return;
    (view as unknown as LifelineUi).clearLifelineUi?.();
  };
  window.addEventListener("pointerdown", onPointerDown, true);
  return () => window.removeEventListener("pointerdown", onPointerDown, true);
}
