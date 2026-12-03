import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { Accent } from "./diagram-accent.js";
import { DIAGRAM_ACCENTS } from "./diagram-theme.js";

/**
 * 고른 도형의 강조 색. Visimer 선택 메뉴 안에 [색] 버튼으로 들어가고, 누르면 메뉴 위로 기본 + 6색 판이 펼쳐진다.
 * 버튼에는 지금 색을 보인다.
 */
export function AccentPicker({ current, onPick }: { readonly current: Accent | null; readonly onPick: (accent: Accent | null) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (accent: Accent | null): void => {
    setOpen(false);
    onPick(accent);
  };
  return (
    <span className="diagram-popover-picker">
      <button
        type="button"
        className="mw-popover-btn has-panel"
        title="색"
        aria-label="색"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={current === null ? "diagram-accent-face default" : "diagram-accent-face"} style={current === null ? undefined : { background: current.fill, borderColor: current.stroke }} />
        <span className="mw-caret">
          <ChevronDown size={9} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="diagram-popover-panel" role="group" aria-label="강조 색">
          <div className="mw-popover-panel-title">색</div>
          <div className="diagram-accent-grid">
            <button type="button" className={current === null ? "diagram-accent default active" : "diagram-accent default"} aria-label="기본 색" title="기본" onClick={() => pick(null)} />
            {DIAGRAM_ACCENTS.map((accent) => (
              <button
                key={accent.name}
                type="button"
                className={accent === current ? "diagram-accent active" : "diagram-accent"}
                aria-label={`강조 ${accent.name}`}
                title={accent.name}
                style={{ background: accent.fill, borderColor: accent.stroke }}
                onClick={() => pick(accent)}
              />
            ))}
          </div>
        </div>
      )}
    </span>
  );
}
