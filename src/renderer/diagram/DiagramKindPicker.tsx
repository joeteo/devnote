import { useEffect, useRef, useState } from "react";
import { OFFERED_DIAGRAM_KINDS, type DiagramKind } from "@shared/diagram/diagram-kinds.js";
import { renderDiagram } from "./mermaid-render.js";
import "./diagram-editor.css";

/** 넣을 다이어그램 종류를 고른다. 카드마다 그 종류의 예시 그림을 작게 보인다. */
export function DiagramKindPicker({ onPick, onClose }: { readonly onPick: (kind: DiagramKind) => void; readonly onClose: () => void }) {
  const [previews, setPreviews] = useState<Readonly<Record<string, string>>>({});
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    let alive = true;
    for (const kind of OFFERED_DIAGRAM_KINDS) {
      void renderDiagram(kind.sample).then((result) => {
        if (alive && result.ok) setPreviews((current) => ({ ...current, [kind.id]: result.svg }));
      });
    }
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div
        className="diagram-kind-picker"
        role="dialog"
        aria-label="다이어그램 종류"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") onClose();
        }}
      >
        <h2>다이어그램 넣기</h2>
        <p>종류를 고르면 짧은 예시가 든 다이어그램을 넣고 편집 화면을 엽니다.</p>
        <div className="diagram-kind-grid">
          {OFFERED_DIAGRAM_KINDS.map((kind, index) => (
            <button key={kind.id} ref={index === 0 ? firstRef : undefined} type="button" className="diagram-kind-card" onClick={() => onPick(kind)}>
              <span className="diagram-kind-preview" dangerouslySetInnerHTML={{ __html: previews[kind.id] ?? "" }} />
              <span className="diagram-kind-name">{kind.name}</span>
              <span className="diagram-kind-description">{kind.description}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
