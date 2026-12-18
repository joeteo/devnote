import { useEffect, useMemo, useRef } from "react";
import { drawWaveDrom } from "./diagram-render.js";
import { diagramEditorText } from "./messages/index.js";

/**
 * 편집 화면의 WaveDrom 그림. 코드를 고치는 동안 읽지 못하는 코드가 되면 마지막으로 그린 그림을 두고 아래에 까닭을 보인다.
 * 레지스터는 필드 칸을 누르면 그 필드를 고른다(빈 곳을 누르면 푼다).
 */
export function WaveDromPreview({ code, register, selected, onSelect }: { readonly code: string; readonly register: boolean; readonly selected: number | null; readonly onSelect: (index: number | null) => void }) {
  const drawn = useMemo(() => drawWaveDrom(code, register), [code, register]);
  const lastGood = useRef<string>("");
  if (drawn.ok) lastGood.current = drawn.svg;
  const pictureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    for (const hit of Array.from(pictureRef.current?.querySelectorAll<SVGRectElement>("rect[data-field-index]") ?? [])) {
      hit.classList.toggle("is-selected", Number(hit.dataset["fieldIndex"]) === selected);
    }
  });

  const text = diagramEditorText();
  return (
    <div className="wavedrom-preview">
      <div
        ref={pictureRef}
        className="wavedrom-picture"
        dangerouslySetInnerHTML={{ __html: lastGood.current }}
        onMouseDown={(event) => {
          const hit = event.target instanceof Element ? event.target.closest("rect[data-field-index]") : null;
          onSelect(hit === null ? null : Number(hit.getAttribute("data-field-index")));
        }}
      />
      {!drawn.ok && (
        <div className="wavedrom-error" role="alert">
          <strong>{text.cannotDraw}</strong>
          <span>{drawn.error}</span>
        </div>
      )}
    </div>
  );
}
