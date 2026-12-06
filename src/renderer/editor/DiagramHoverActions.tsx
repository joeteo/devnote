import type { Editor } from "@tiptap/core";
import { Maximize2, PenLine } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import { editorText } from "./messages/index.js";

export interface DiagramTarget {
  /** 다이어그램 블록의 위치 */
  readonly pos: number;
  /** Mermaid 코드 */
  readonly source: string;
  readonly caption: string;
}

interface Spot extends DiagramTarget {
  /** 시트 안에서 그림 오른쪽 위 */
  readonly top: number;
  readonly right: number;
  /** 그려졌는지. 그리지 못한 그림은 크게 볼 것이 없다 */
  readonly drawn: boolean;
}

/** 다이어그램에 마우스를 올리면 오른쪽 위에 [크게 보기][편집]이 나타난다. 이미지 블록의 버튼과 같다. */
export function DiagramHoverActions({
  editor,
  sheetRef,
  onZoom,
  onEdit,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly onZoom: (target: DiagramTarget) => void;
  readonly onEdit: (pos: number) => void;
}) {
  const [spot, setSpot] = useState<Spot | null>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet === null) return;
    const onMove = (event: MouseEvent): void => {
      const target = event.target as Element | null;
      if (target?.closest(".diagram-actions") != null) return;
      const figure = target?.closest<HTMLElement>(".note-body figure[data-diagram]");
      const frame = figure?.querySelector(".diagram-frame");
      if (figure == null || frame == null) {
        setSpot(null);
        return;
      }
      const pos = editor.view.posAtDOM(figure, 0) - 1;
      const node = editor.state.doc.nodeAt(pos);
      const frameRect = frame.getBoundingClientRect();
      const sheetRect = sheet.getBoundingClientRect();
      setSpot({
        pos,
        source: node?.type.name === "diagram" ? (node.attrs["source"] as string) : "",
        caption: node?.type.name === "diagram" ? node.textContent : "",
        top: frameRect.top - sheetRect.top,
        right: frameRect.right - sheetRect.left,
        drawn: frame.querySelector("svg") !== null && !frame.classList.contains("has-error"),
      });
    };
    const onLeave = (): void => setSpot(null);
    sheet.addEventListener("mousemove", onMove);
    sheet.addEventListener("mouseleave", onLeave);
    return () => {
      sheet.removeEventListener("mousemove", onMove);
      sheet.removeEventListener("mouseleave", onLeave);
    };
  }, [editor, sheetRef]);

  if (spot === null) return null;
  const text = editorText();
  return (
    <div className="image-actions diagram-actions" style={{ top: spot.top + 8, left: spot.right - 8 }}>
      {spot.drawn && (
        <button
          type="button"
          aria-label={text.viewLarger}
          title={text.viewLarger}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onZoom(spot);
            setSpot(null);
          }}
        >
          <Maximize2 size={15} aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-label={text.edit}
        title={text.editByDoubleClick}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          onEdit(spot.pos);
          setSpot(null);
        }}
      >
        <PenLine size={15} aria-hidden />
      </button>
    </div>
  );
}
