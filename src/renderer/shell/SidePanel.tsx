import { PanelRightClose, PanelRightOpen } from "lucide-react";

interface SidePanelProps {
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** 우측 목차 패널. 목차 내용은 M2 에서 편집기가 채운다. */
export function SidePanel({ open, onToggle }: SidePanelProps) {
  const toggleButton = (
    <button
      type="button"
      className="icon-button"
      aria-label={open ? "패널 접기" : "패널 펼치기"}
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? <PanelRightClose size={15} aria-hidden /> : <PanelRightOpen size={15} aria-hidden />}
    </button>
  );

  if (!open) {
    return (
      <aside className="side-panel collapsed" aria-label="보조 패널">
        {toggleButton}
      </aside>
    );
  }

  return (
    <aside className="side-panel" aria-label="보조 패널">
      <div className="side-panel-header">
        <span className="side-panel-title">목차</span>
        {toggleButton}
      </div>
      <p className="empty-state small">노트를 열면 제목 목록이 여기 나온다.</p>
    </aside>
  );
}
