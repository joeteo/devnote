import { Ban, Circle, Droplets, Grid3x3, Highlighter, Minus, MousePointer2, MoveUpRight, PenLine, Square, Type, Crop, type LucideIcon } from "lucide-react";
import { TOOL_RAIL, type ToolId } from "./tools.js";

const ICONS: Partial<Record<ToolId, LucideIcon>> = {
  select: MousePointer2,
  rect: Square,
  ellipse: Circle,
  arrow: MoveUpRight,
  line: Minus,
  pen: PenLine,
  highlight: Highlighter,
  text: Type,
  crop: Crop,
  mosaic: Grid3x3,
  blur: Droplets,
};

/** 왼쪽 도구 막대. 단축키를 늘 보인다. */
export function ToolRail({ tool, onChange }: { readonly tool: ToolId; readonly onChange: (tool: ToolId) => void }) {
  return (
    <div className="image-tool-rail" role="toolbar" aria-label="편집 도구" aria-orientation="vertical">
      {TOOL_RAIL.map((info, index) => {
        if (info === null) return <div key={`gap-${index}`} className="image-tool-gap" />;
        const Icon = ICONS[info.id] ?? Ban;
        const glyph =
          info.id === "counter" ? (
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
              <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <text x="12" y="16" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="currentColor">1</text>
            </svg>
          ) : (
            <Icon size={17} aria-hidden />
          );
        return (
          <button
            key={info.id}
            type="button"
            aria-label={`${info.name} (${info.key})`}
            title={`${info.name} (${info.key})`}
            aria-pressed={tool === info.id}
            onClick={() => onChange(info.id)}
          >
            {glyph}
            <span className="image-tool-key">{info.key}</span>
          </button>
        );
      })}
    </div>
  );
}
