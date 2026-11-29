import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { CALLOUT_STYLES, calloutStyleOf } from "./callout-kinds.js";
import { focusEditorNow } from "./focus-now.js";

/** 콜아웃: 왼쪽 아이콘을 누르면 종류를 바꾼다. 본문은 ProseMirror 가 편집한다. */
export function CalloutView({ node, updateAttributes, editor }: NodeViewProps) {
  const current = calloutStyleOf(node.attrs["kind"]);
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);


  const Icon = current.icon;
  return (
    <NodeViewWrapper className="callout" data-callout={current.kind}>
      <div
        className="callout-picker"
        contentEditable={false}
        ref={pickerRef}
        // 누르는 동안 편집기 선택을 옮기지 않는다
        onMouseDown={(event) => event.preventDefault()}
      >
        <button
          type="button"
          className="callout-icon"
          aria-label="콜아웃 종류"
          aria-expanded={open}
          title={current.name}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon size={16} strokeWidth={2} aria-hidden />
        </button>
        {open && (
          <div className="callout-menu">
            <div role="listbox" aria-label="콜아웃 종류 목록">
              {CALLOUT_STYLES.map((style) => {
                const OptionIcon = style.icon;
                const active = style.kind === current.kind;
                return (
                  <button
                    key={style.kind}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={active ? "active" : undefined}
                    data-callout={style.kind}
                    onClick={() => {
                      updateAttributes({ kind: style.kind });
                      setOpen(false);
                      focusEditorNow(editor);
                    }}
                  >
                    <OptionIcon size={14} aria-hidden />
                    {style.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  );
}
