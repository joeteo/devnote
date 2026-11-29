import type { Editor } from "@tiptap/core";
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

/** 대상 아래에 놓을 자리. 대상 사각형과 입력창 폭을 받아 왼쪽·위 좌표를 낸다. */
export type PlacePopover = (anchor: DOMRect, width: number) => { readonly left: number; readonly top: number };

/**
 * 편집기 안 대상(수식·각주·커서)에 붙어 다니는 입력창의 자리.
 * 스크롤·창 크기가 바뀌면 다시 잰다. 대상이 편집 화면 밖으로 나가면 숨기고 돌아오면 다시 보인다.
 */
export function useAnchoredPopover(
  editor: Editor,
  anchorRect: () => DOMRect | null,
  boxRef: RefObject<HTMLElement | null>,
  fallbackWidth: number,
  place: PlacePopover,
): CSSProperties {
  // 처음부터 숨기면 여는 순간 입력칸에 초점이 들어가지 않는다. 자리는 그리기 전(layout effect)에 잡는다
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const anchor = anchorRect();
      if (anchor === null) return;
      const viewport = editor.view.dom.closest(".editor-scroll")?.getBoundingClientRect();
      const visible = viewport === undefined || (anchor.bottom > viewport.top && anchor.top < viewport.bottom);
      const width = boxRef.current?.getBoundingClientRect().width ?? fallbackWidth;
      const { left, top } = place(anchor, width);
      setStyle({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top, visibility: visible ? "visible" : "hidden" });
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    // 편집 화면은 자기 안에서 스크롤한다. 캡처 단계로 받아야 안쪽 스크롤도 들린다
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
    // 대상과 자리 계산은 열려 있는 동안 바뀌지 않는다
  }, [editor]);

  return style;
}
