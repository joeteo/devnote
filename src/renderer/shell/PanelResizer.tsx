import { useRef, type PointerEvent } from "react";
import { clampPanelWidth, savePanelWidth, type PanelWidthRule } from "./panel-layout.js";
import { shellText } from "./messages/index.js";

interface PanelResizerProps {
  readonly rule: PanelWidthRule;
  /** 패널이 붙은 쪽. 오른쪽 패널은 왼쪽으로 끌수록 넓어진다 */
  readonly side: "left" | "right";
  readonly label: string;
  readonly width: number;
  /** 끌기 시작할 때 본문 칸을 남기고 쓸 수 있는 최대 폭 */
  readonly room: () => number;
  readonly onResize: (width: number) => void;
}

/** 패널과 본문 사이 경계. 끌어서 폭을 바꾸고 두 번 누르면 기본 폭 */
export function PanelResizer({ rule, side, label, width, room, onResize }: PanelResizerProps) {
  const text = shellText();
  const start = useRef<{ readonly x: number; readonly width: number; readonly room: number } | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width, room: room() };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (start.current === null) return;
    const moved = event.clientX - start.current.x;
    onResize(clampPanelWidth(rule, start.current.width + (side === "left" ? moved : -moved), start.current.room));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    if (start.current === null) return;
    start.current = null;
    savePanelWidth(rule, width);
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div
      className={`panel-resizer ${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      title={text.resizeHint}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => {
        onResize(rule.initial);
        savePanelWidth(rule, rule.initial);
      }}
    />
  );
}
