import { Ban, Circle, Droplets, Grid3x3, Highlighter, Minus, MousePointer2, MoveUpRight, PenLine, Square, type LucideIcon } from "lucide-react";
import { TOOL_RAIL, type ToolId } from "./tools.js";

const ICONS: Partial<Record<ToolId, LucideIcon>> = {
  select: MousePointer2,
  rect: Square,
  ellipse: Circle,
  arrow: MoveUpRight,
  line: Minus,
  pen: PenLine,
  highlight: Highlighter,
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
        return (
          <button
            key={info.id}
            type="button"
            aria-label={`${info.name} (${info.key})`}
            title={`${info.name} (${info.key})`}
            aria-pressed={tool === info.id}
            onClick={() => onChange(info.id)}
          >
            <Icon size={17} aria-hidden />
            <span className="image-tool-key">{info.key}</span>
          </button>
        );
      })}
    </div>
  );
}
