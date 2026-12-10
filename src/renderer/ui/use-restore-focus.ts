import { useEffect, useRef } from "react";

/**
 * 팝업(대화상자·메뉴)이 닫히면 초점을 열기 직전 자리로 돌려준다. 열려 있는 동안 그려지는 컴포넌트에서 부른다.
 * 닫힌 뒤 초점이 갈 곳을 잃었을 때(문서 본체)만 돌려준다. 고른 동작이 다른 곳(편집기 등)에 초점을 줬으면 그대로 둔다
 */
export function useRestoreFocus(active = true): void {
  const opener = useRef<HTMLElement | null>(null);
  const wasActive = useRef(false);
  // 그리기 전에 읽는다. 팝업이 열리며 제 칸에 초점을 옮기기 전의 자리다
  if (active && !wasActive.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  wasActive.current = active;

  useEffect(() => {
    if (!active) return;
    return () => {
      const previous = opener.current;
      // 팝업 요소가 문서에서 빠진 뒤에 본다
      queueMicrotask(() => {
        const lost = document.activeElement === null || document.activeElement === document.body;
        if (lost && previous?.isConnected === true) previous.focus({ preventScroll: true });
      });
    };
  }, [active]);
}
