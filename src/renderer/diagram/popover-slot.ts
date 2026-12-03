import { useEffect, useState, type RefObject } from "react";

/**
 * Visimer 선택 메뉴 안에 앱 버튼을 둘 자리. 메뉴의 펼치는 버튼(모양·화살표 등) 뒤, 글자 고치기·삭제 앞에 둔다.
 * Visimer 는 메뉴를 열 때마다 새로 그리므로 그때마다 자리를 다시 만든다. 메뉴가 없으면 null.
 */
export function usePopoverSlot(canvasRef: RefObject<HTMLElement | null>, ready: boolean): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!ready || canvas === null) return;
    const place = (): void => {
      const popover = canvas.querySelector<HTMLElement>(".mw-popover");
      if (popover === null) {
        setSlot(null);
        return;
      }
      let host = popover.querySelector<HTMLElement>(":scope > .diagram-popover-slot");
      if (host === null) {
        host = document.createElement("span");
        host.className = "diagram-popover-slot";
        popover.insertBefore(host, popover.querySelector(":scope > .mw-popover-btn:not(.has-panel)"));
      }
      setSlot(host);
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(canvas, { subtree: true, childList: true });
    return () => observer.disconnect();
  }, [canvasRef, ready]);

  return slot;
}
