import { ChevronDown, Group, Type, Ungroup } from "lucide-react";
import { useState } from "react";
import { enclosingFragment, fragmentHeader, FRAGMENT_CHOICES, renameFragment, unwrapFragment, wrapLine, type FragmentChoice } from "./sequence-fragment.js";

/**
 * 시퀀스 메시지 메뉴의 조각 버튼. 조각 밖 메시지면 [조각 ▾](반복·조건으로 감싸기),
 * 조각 안이면 [조각 제목 ▾](제목 고치기)과 [조각 풀기]. 조각은 한 겹만 둔다.
 */
export function FragmentAction({ code, lineIndex, onChange }: { readonly code: string; readonly lineIndex: number; readonly onChange: (next: string) => void }) {
  const [open, setOpen] = useState(false);
  const fragment = enclosingFragment(code, lineIndex);

  if (fragment !== null) {
    const header = fragmentHeader(code, fragment);
    return (
      <>
        {header.keyword !== "rect" && (
          <span className="diagram-popover-picker">
            <button type="button" className="mw-popover-btn has-panel" title="조각 제목" aria-label="조각 제목" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
              <Type size={15} aria-hidden />
              <span className="mw-caret">
                <ChevronDown size={9} aria-hidden />
              </span>
            </button>
            {open && (
              <div className="diagram-popover-panel" role="group" aria-label="조각 제목">
                <div className="mw-popover-panel-title">조각 제목</div>
                <input
                  className="diagram-fragment-title"
                  aria-label="조각 제목"
                  defaultValue={header.title}
                  autoFocus
                  onKeyDown={(event) => {
                    // Visimer 가 Backspace·Delete 를 고른 메시지 지우기로 받지 않게 여기서 멈춘다
                    event.stopPropagation();
                    if (event.key === "Enter") {
                      setOpen(false);
                      onChange(renameFragment(code, fragment, event.currentTarget.value));
                    } else if (event.key === "Escape") setOpen(false);
                  }}
                />
              </div>
            )}
          </span>
        )}
        <button type="button" className="mw-popover-btn" title="조각 풀기" aria-label="조각 풀기" onClick={() => onChange(unwrapFragment(code, fragment))}>
          <Ungroup size={15} aria-hidden />
        </button>
      </>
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

/** 시퀀스 메시지를 여럿 골랐을 때 캔버스 아래에 뜨는 막대. Visimer 는 여럿을 고르면 메뉴를 띄우지 않는다 */
export function FragmentSelectionBar({ count, onWrap }: { readonly count: number; readonly onWrap: (choice: FragmentChoice) => void }) {
  return (
    <div className="diagram-selection-bar" role="group" aria-label="고른 메시지">
      <span>메시지 {count}개</span>
      {FRAGMENT_CHOICES.map((choice) => (
        <button key={choice.kind} type="button" onClick={() => onWrap(choice)}>
          {choice.label}으로 감싸기
        </button>
      ))}
    </div>
  );
}
