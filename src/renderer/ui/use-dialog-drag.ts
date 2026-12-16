import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";

interface Offset {
  readonly x: number;
  readonly y: number;
}

const CENTERED: Offset = { x: 0, y: 0 };

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), Math.max(min, max));

/** 창이 바탕(부모) 안에 남는 가장 가까운 자리. rect 는 지금 자리 from 에서 잰 것이다 */
function insideParent(dialog: HTMLElement, from: Offset, to: Offset): Offset {
  const parent = dialog.parentElement?.getBoundingClientRect();
  if (parent === undefined) return to;
  const rect = dialog.getBoundingClientRect();
  return {
    x: clamp(to.x, from.x + parent.left - rect.left, from.x + parent.right - rect.right),
    y: clamp(to.y, from.y + parent.top - rect.top, from.y + parent.bottom - rect.bottom),
  };
}

/**
 * 가운데 놓인 창을 머리줄로 끌어 옮긴다. 앱 창 밖으로는 나가지 않고, 닫았다 열면 다시 가운데다.
 * moved 는 한 번이라도 끌었는지다. 바탕을 걷어 뒤를 보여 줄 때 쓴다
 * 자리는 left·top 으로 준다. transform 을 쓰면 창 안의 fixed 메뉴가 엉뚱한 자리에 뜬다
 */
export function useDialogDrag(dialog: RefObject<HTMLElement | null>) {
  const [offset, setOffset] = useState(CENTERED);
  const [moved, setMoved] = useState(false);
  const current = useRef(offset);
  current.current = offset;
  const start = useRef<{ readonly pointer: Offset; readonly offset: Offset } | null>(null);

  const moveTo = (to: Offset): void => {
    if (dialog.current === null) return;
    const next = insideParent(dialog.current, current.current, to);
    if (next.x !== current.current.x || next.y !== current.current.y) setOffset(next);
  };

  // 앱 창을 줄여도 창이 밖에 남지 않는다
  useEffect(() => {
    const onResize = (): void => moveTo(current.current);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const stop = (): void => {
    start.current = null;
  };
  return {
    moved,
    dialogStyle: { position: "relative", left: offset.x, top: offset.y } satisfies CSSProperties,
    handleProps: {
      onPointerDown: (event: PointerEvent<HTMLElement>): void => {
        if (event.button !== 0 || (event.target as Element).closest("button") !== null) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { pointer: { x: event.clientX, y: event.clientY }, offset };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>): void => {
        if (start.current === null) return;
        const { pointer, offset: from } = start.current;
        if (event.clientX === pointer.x && event.clientY === pointer.y) return;
        setMoved(true);
        moveTo({ x: from.x + event.clientX - pointer.x, y: from.y + event.clientY - pointer.y });
      },
      onPointerUp: stop,
      onPointerCancel: stop,
    },
  };
}
