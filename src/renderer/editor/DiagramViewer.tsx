import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { renderDiagram } from "../diagram/mermaid-render.js";
import type { DiagramTarget } from "./DiagramHoverActions.js";
import { ViewerOverlay } from "./ViewerOverlay.js";
import { editorText } from "./messages/index.js";

/** 맞춤 크기로 키우는 한도(그린 크기의 배수). 작은 그림을 창 가득 키우면 글자가 지나치게 커진다 */
const FIT_SCALE_MAX = 2;

/**
 * 다이어그램 크게 보기. 이미지 확대 뷰와 같다: 창에 맞춰 보이고, 그린 크기가 창보다 크면
 * 누를 때마다 그린 크기와 맞춤 크기를 오간다. 벡터라 작은 그림은 창에 맞춰 키운다.
 */
export function DiagramViewer({
  target,
  onClose,
  onEdit,
}: {
  readonly target: DiagramTarget;
  readonly onClose: () => void;
  readonly onEdit: (pos: number) => void;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [actualSize, setActualSize] = useState(false);
  const [larger, setLarger] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);

  // 노트에 그린 것과 같은 코드라 캐시에서 바로 온다
  useEffect(() => {
    let current = true;
    void renderDiagram(target.source).then((result) => {
      if (current && result.ok) setSvg(result.svg);
    });
    return () => {
      current = false;
    };
  }, [target.source]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const drawing = card?.querySelector("svg");
    const overlay = card?.closest<HTMLElement>(".viewer-overlay");
    if (card == null || drawing == null || overlay == null) return;
    const fit = (): void => {
      const { width, height } = drawing.viewBox.baseVal;
      if (width <= 0 || height <= 0) return;
      const stage = getComputedStyle(card.parentElement ?? card);
      const box = getComputedStyle(card);
      const captionSpace = captionRef.current === null ? 0 : captionRef.current.offsetHeight + parseFloat(stage.rowGap || "0");
      const roomWidth = overlay.clientWidth - parseFloat(stage.paddingLeft) - parseFloat(stage.paddingRight) - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
      const roomHeight = overlay.clientHeight - parseFloat(stage.paddingTop) - parseFloat(stage.paddingBottom) - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) - captionSpace;
      const fitScale = Math.min(roomWidth / width, roomHeight / height, FIT_SCALE_MAX);
      const scale = actualSize ? 1 : fitScale;
      drawing.style.width = `${width * scale}px`;
      drawing.style.height = `${height * scale}px`;
      setLarger(fitScale < 1);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [svg, actualSize]);

  return (
    <ViewerOverlay onClose={onClose} onEdit={() => onEdit(target.pos)}>
      <div className={actualSize ? "viewer-stage actual" : "viewer-stage"}>
        <div
          ref={cardRef}
          className={larger ? "viewer-diagram zoomable" : "viewer-diagram"}
          role="img"
          aria-label={target.caption === "" ? editorText().diagram : target.caption}
          onClick={(event) => {
            event.stopPropagation();
            if (larger) setActualSize((actual) => !actual);
          }}
          dangerouslySetInnerHTML={svg === null ? undefined : { __html: svg }}
        />
        {target.caption !== "" && !actualSize && (
          <p ref={captionRef} className="viewer-caption">
            {target.caption}
          </p>
        )}
      </div>
    </ViewerOverlay>
  );
}
