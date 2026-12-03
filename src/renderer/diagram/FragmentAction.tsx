import { ChevronDown, Group, Ungroup } from "lucide-react";
import { useState } from "react";
import { enclosingFragment, FRAGMENT_CHOICES, unwrapFragment, wrapLine } from "./sequence-fragment.js";

/**
 * 시퀀스 메시지 메뉴의 조각 버튼. 조각 밖 메시지면 [조각 ▾](반복·조건으로 감싸기), 조각 안이면 [조각 풀기].
 * 조각은 한 겹만 둔다.
 */
export function FragmentAction({ code, lineIndex, onChange }: { readonly code: string; readonly lineIndex: number; readonly onChange: (next: string) => void }) {
  const [open, setOpen] = useState(false);
  const fragment = enclosingFragment(code, lineIndex);

  if (fragment !== null) {
    return (
      <button type="button" className="mw-popover-btn" title="조각 풀기" aria-label="조각 풀기" onClick={() => onChange(unwrapFragment(code, fragment))}>
        <Ungroup size={15} aria-hidden />
      </button>
    );
  }
  return (
    <span className="diagram-popover-picker">
      <button type="button" className="mw-popover-btn has-panel" title="조각" aria-label="조각" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Group size={15} aria-hidden />
        <span className="mw-caret">
          <ChevronDown size={9} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="diagram-popover-panel" role="group" aria-label="조각으로 감싸기">
          <div className="mw-popover-panel-title">조각으로 감싸기</div>
          <div className="diagram-fragment-choices">
            {FRAGMENT_CHOICES.map((choice) => (
              <button
                key={choice.kind}
                type="button"
                className="diagram-fragment-choice"
                onClick={() => {
                  setOpen(false);
                  onChange(wrapLine(code, lineIndex, choice));
                }}
              >
                <span>{choice.label}</span>
                <code>{choice.kind}</code>
              </button>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}
