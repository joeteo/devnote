import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { useOutlineStore } from "../editor/outline-store.js";
import { shellText } from "./messages/index.js";
import { WhatsNewPanel } from "./WhatsNewPanel.js";
import { useWhatsNewStore } from "./whats-new-store.js";

interface SidePanelProps {
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** 우측 목차 패널. 열린 노트의 제목 1·2·3 을 보이고, 지금 읽는 구간을 진하게 한다. 업데이트 뒤에는 그 자리에 새 기능을 보인다 */
export function SidePanel({ open, onToggle }: SidePanelProps) {
  const text = shellText();
  const whatsNew = useWhatsNewStore((state) => state.notes);
  if (whatsNew !== null) return <WhatsNewPanel release={whatsNew} />;
  const toggleButton = (
    <button
      type="button"
      className="icon-button"
      aria-label={open ? text.collapsePanel : text.expandPanel}
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? <PanelRightClose size={15} aria-hidden /> : <PanelRightOpen size={15} aria-hidden />}
    </button>
  );

  if (!open) {
    return (
      <aside className="side-panel collapsed" aria-label={text.sidePanel}>
        {toggleButton}
      </aside>
    );
  }

  return (
    <aside className="side-panel" aria-label={text.sidePanel}>
      <div className="side-panel-header">
        <span className="side-panel-title">{text.outline}</span>
        {toggleButton}
      </div>
      <Outline />
    </aside>
  );
}

function Outline() {
  const text = shellText();
  const headings = useOutlineStore((state) => state.headings);
  const active = useOutlineStore((state) => state.active);
  const jump = useOutlineStore((state) => state.jump);

  if (headings === null) return <p className="empty-state small">{text.outlineWithoutNote}</p>;
  if (headings.length === 0) return <p className="empty-state small">{text.outlineWithoutHeadings}</p>;
  return (
    <nav className="outline" aria-label={text.outline}>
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
