import { useEffect, useRef, useState } from "react";
import { diagramKinds, type DiagramKind } from "@shared/diagram/diagram-kinds.js";
import { renderDiagram } from "./mermaid-render.js";
import { diagramEditorText } from "./messages/index.js";
import "./diagram-editor.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 넣을 다이어그램 종류를 고른다. 카드마다 그 종류의 예시 그림을 작게 보인다. */
export function DiagramKindPicker({ onPick, onClose }: { readonly onPick: (kind: DiagramKind) => void; readonly onClose: () => void }) {
  useRestoreFocus();
  const [previews, setPreviews] = useState<Readonly<Record<string, string>>>({});
  const firstRef = useRef<HTMLButtonElement>(null);
  const [kinds] = useState(diagramKinds);
  const text = diagramEditorText();

  useEffect(() => {
    firstRef.current?.focus();
    let alive = true;
    for (const kind of kinds) {
      void renderDiagram(kind.sample).then((result) => {
        if (alive && result.ok) setPreviews((current) => ({ ...current, [kind.id]: result.svg }));
      });
    }
    return () => {
      alive = false;
    };
  }, [kinds]);

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div
        className="diagram-kind-picker"
        role="dialog"
        aria-label={text.diagramType}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") onClose();
        }}
      >
        <h2>{text.insertDiagram}</h2>
        <p>{text.insertDiagramHint}</p>
        <div className="diagram-kind-grid">
          {kinds.map((kind, index) => (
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
