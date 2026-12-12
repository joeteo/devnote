import { Circle, Crop, Diamond, Droplets, Grid3x3, Highlighter, ImagePlus, Minus, MousePointer2, MoveUpRight, PenLine, Square, Type, type LucideIcon } from "lucide-react";
import { imageEditorText } from "./messages/index.js";
import { PICTURE_KEY, TOOL_RAIL, type ToolId } from "./tools.js";

const ICONS: Readonly<Record<Exclude<ToolId, "counter">, LucideIcon>> = {
  select: MousePointer2,
  rect: Square,
  ellipse: Circle,
  diamond: Diamond,
  arrow: MoveUpRight,
  line: Minus,
  pen: PenLine,
  highlight: Highlighter,
  text: Type,
  crop: Crop,
  mosaic: Grid3x3,
  blur: Droplets,
};

function CounterGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="12" y="16" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="currentColor">
        1
      </text>
    </svg>
  );
}

/** 왼쪽 도구 막대. 단축키를 늘 보인다 */
export function ToolRail({ tool, onChange, onInsertPicture }: { readonly tool: ToolId; readonly onChange: (tool: ToolId) => void; readonly onInsertPicture: () => void }) {
  const text = imageEditorText();
  return (
    <div className="image-tool-rail" role="toolbar" aria-label={text.toolRail} aria-orientation="vertical">
      {TOOL_RAIL.map((info, index) => {
        if (info === null) return <div key={`gap-${index}`} className="image-tool-gap" />;
        if (info === "picture") {
          const pictureLabel = `${text.insertPicture} (${PICTURE_KEY})`;
          return (
            <button key="picture" type="button" aria-label={pictureLabel} title={pictureLabel} onMouseDown={(event) => event.preventDefault()} onClick={onInsertPicture}>
              <ImagePlus size={17} aria-hidden />
              <span className="image-tool-key">{PICTURE_KEY}</span>
            </button>
          );
        }
        const Icon = info.id === "counter" ? null : ICONS[info.id];
        const label = `${text.toolName(info.id)} (${info.key})`;
        return (
          <button key={info.id} type="button" aria-label={label} title={label} aria-pressed={tool === info.id}
            // 눌러도 포커스를 가져가지 않는다. 남은 포커스가 Esc 같은 키 뒤에 키보드 선택 테두리로 그려진다
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(info.id)}>
            {Icon === null ? <CounterGlyph /> : <Icon size={17} aria-hidden />}
            <span className="image-tool-key">{info.key}</span>
          </button>
        );
      })}
    </div>
  );
}
