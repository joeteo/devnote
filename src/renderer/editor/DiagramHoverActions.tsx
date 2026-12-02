import type { Editor } from "@tiptap/core";
import { PenLine } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";

interface Spot {
  readonly pos: number;
  /** 시트 안에서 그림 오른쪽 위 */
  readonly top: number;
  readonly right: number;
}

/** 다이어그램에 마우스를 올리면 오른쪽 위에 [편집]이 나타난다. 이미지 블록의 버튼과 같은 모양이다. */
export function DiagramHoverActions({
  editor,
  sheetRef,
  onEdit,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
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
      const frameRect = frame.getBoundingClientRect();
      const sheetRect = sheet.getBoundingClientRect();
      setSpot({ pos: editor.view.posAtDOM(figure, 0) - 1, top: frameRect.top - sheetRect.top, right: frameRect.right - sheetRect.left });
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
  return (
    <div className="image-actions diagram-actions" style={{ top: spot.top + 8, left: spot.right - 8 }}>
      <button
        type="button"
        aria-label="편집"
        title="편집 (더블클릭)"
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
