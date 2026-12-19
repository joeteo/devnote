import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

const GAP = 8;

interface FieldPanelAnchorProps {
  /** 그림이 든 칸. 창은 그 부모(편집 영역)를 기준으로 놓인다 */
  readonly canvasRef: RefObject<HTMLElement | null>;
  /** 고른 필드 칸의 Visimer 항목(item:N) */
  readonly entity: string;
  readonly children: ReactNode;
}

/** 패킷 필드 창을 고른 칸 바로 아래(모자라면 위)에 띄운다. 그림을 옮기거나 키워도 따라가게 매 화면 그릴 때 자리를 잡는다 */
export function FieldPanelAnchor({ canvasRef, entity, children }: FieldPanelAnchorProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let frame = 0;
    const place = (): void => {
      const anchor = anchorRef.current;
      const area = anchor?.offsetParent?.getBoundingClientRect();
      const block = canvasRef.current?.querySelector(`svg rect.packetBlock[data-mw-entity="${CSS.escape(entity)}"]`)?.getBoundingClientRect();
      if (anchor !== null && area !== undefined && block !== undefined) {
        const width = anchor.offsetWidth;
        const height = anchor.offsetHeight;
        const left = Math.max(GAP, Math.min(block.left + block.width / 2 - width / 2 - area.left, area.width - width - GAP));
        const below = block.bottom - area.top + GAP;
        const top = below + height <= area.height ? below : Math.max(GAP, block.top - area.top - GAP - height);
        anchor.style.left = `${Math.round(left)}px`;
        anchor.style.top = `${Math.round(top)}px`;
        anchor.style.visibility = "visible";
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvasRef, entity]);
  return (
    <div ref={anchorRef} className="packet-field-anchor" style={{ visibility: "hidden" }}>
      {children}
    </div>
  );
}
