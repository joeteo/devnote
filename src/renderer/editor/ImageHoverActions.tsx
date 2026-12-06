import type { Editor } from "@tiptap/core";
import { Maximize2, PenLine } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import { editorText } from "./messages/index.js";

export interface FigureTarget {
  /** 이미지 블록의 위치 */
  readonly pos: number;
  readonly imageId: string;
  readonly caption: string;
}

interface Spot extends FigureTarget {
  /** 시트 안에서 이미지 오른쪽 위 */
  readonly top: number;
  readonly right: number;
}

/** 마우스 아래의 이미지 블록. 버튼 위에 있으면 직전 것을 그대로 둔다. */
function spotOf(editor: Editor, sheet: HTMLElement, figure: HTMLElement): Spot | null {
  const image = figure.querySelector("img");
  const imageId = figure.getAttribute("data-img");
  if (image === null || imageId === null) return null;
  const pos = editor.view.posAtDOM(figure, 0) - 1;
  const node = editor.state.doc.nodeAt(pos);
  const imageRect = image.getBoundingClientRect();
  const sheetRect = sheet.getBoundingClientRect();
  return {
    pos,
    imageId,
    caption: node?.type.name === "figure" ? node.textContent : "",
    top: imageRect.top - sheetRect.top,
    right: imageRect.right - sheetRect.left,
  };
}

/** 이미지에 마우스를 올리면 오른쪽 위에 버튼이 나타난다. 고르지 않고 한 번에 누른다. */
export function ImageHoverActions({
  editor,
  sheetRef,
  onZoom,
  onEdit,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly onZoom: (target: FigureTarget) => void;
  readonly onEdit: (pos: number) => void;
}) {
  const [spot, setSpot] = useState<Spot | null>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet === null) return;
    const onMove = (event: MouseEvent): void => {
      const target = event.target as Element | null;
      if (target?.closest(".image-actions") != null) return;
      const figure = target?.closest<HTMLElement>(".note-body figure[data-img]");
      setSpot(figure == null ? null : spotOf(editor, sheet, figure));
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
    <div className="image-actions" style={{ top: spot.top + 8, left: spot.right - 8 }}>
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
