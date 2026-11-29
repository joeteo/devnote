import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { useOutlineStore } from "../editor/outline-store.js";

interface SidePanelProps {
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** 우측 목차 패널. 열린 노트의 제목 1·2·3 을 보이고, 지금 읽는 구간을 진하게 한다. */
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
      <Outline />
    </aside>
  );
}

function Outline() {
  const headings = useOutlineStore((state) => state.headings);
  const active = useOutlineStore((state) => state.active);
  const jump = useOutlineStore((state) => state.jump);

  if (headings === null) return <p className="empty-state small">노트를 열면 목차가 여기에 나타납니다.</p>;
  if (headings.length === 0) return <p className="empty-state small">제목을 넣으면 목차가 여기에 나타납니다.</p>;
  return (
    <nav className="outline" aria-label="목차">
      {headings.map((heading, index) => (
        <button
          key={`${heading.pos}-${index}`}
          type="button"
          className={index === active ? "outline-item active" : "outline-item"}
          data-level={heading.level}
          aria-current={index === active ? "location" : undefined}
          title={heading.text}
          onClick={() => jump?.(index)}
        >
          {heading.text}
        </button>
      ))}
    </nav>
  );
}
