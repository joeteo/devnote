import type { Editor } from "@tiptap/core";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import type { ReactNode } from "react";
import type { BlockAlignment } from "./extensions.js";
import type { CellBackground, CellVerticalAlign } from "./table.js";
import { HIGHLIGHT_CHOICES } from "./text-format.js";
import { editorText } from "./messages/index.js";

/** 표 칸 서식(가로 정렬·세로 맞춤·배경색)의 선택지. 우클릭 메뉴와 고른 칸 막대가 함께 쓴다 */

export const CELL_ALIGNS: readonly { readonly align: BlockAlignment | null; readonly label: "alignLeft" | "alignCenter" | "alignRight"; readonly icon: ReactNode }[] = [
  { align: null, label: "alignLeft", icon: <AlignLeft size={14} aria-hidden /> },
  { align: "center", label: "alignCenter", icon: <AlignCenter size={14} aria-hidden /> },
  { align: "right", label: "alignRight", icon: <AlignRight size={14} aria-hidden /> },
];

export const CELL_VERTICAL_ALIGNS: readonly {
  readonly valign: CellVerticalAlign | null;
  readonly label: "alignTop" | "alignMiddle" | "alignBottom";
  readonly at: "top" | "middle" | "bottom";
}[] = [
  { valign: null, label: "alignTop", at: "top" },
  { valign: "middle", label: "alignMiddle", at: "middle" },
  { valign: "bottom", label: "alignBottom", at: "bottom" },
];

export interface CellFormat {
  readonly align: BlockAlignment | null;
  readonly valign: CellVerticalAlign | null;
  readonly background: CellBackground | null;
}

/** 커서가 있는 칸(여럿을 골랐으면 첫 칸)의 서식 */
export function cellFormatOf(editor: Editor): CellFormat {
  const cell = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  return {
    align: (cell["align"] as BlockAlignment | null | undefined) ?? null,
    valign: (cell["valign"] as CellVerticalAlign | null | undefined) ?? null,
    background: (cell["background"] as CellBackground | null | undefined) ?? null,
  };
}

/** 칸 배경: 없음 + 11색, 6칸 두 줄(형광과 같은 자리·같은 계열) */
export function CellBackgroundSwatches({
  current,
  onPick,
  noneLabel,
  nameOf,
}: {
  readonly current: CellBackground | null;
  readonly onPick: (color: CellBackground | null) => void;
  /** 조건부 색처럼 다른 뜻으로 쓸 때의 "없음"·색 이름 */
  readonly noneLabel?: string;
  readonly nameOf?: (color: string) => string;
}) {
  const text = editorText();
  const named = nameOf ?? text.cellBackgroundNamed;
  return (
    <div className="table-menu-swatches">
      <button
        type="button"
        role="menuitemradio"
        aria-checked={current === null}
        aria-label={noneLabel ?? text.noCellBackground}
        title={text.none}
        className={current === null ? "table-menu-swatch none active" : "table-menu-swatch none"}
        onClick={() => onPick(null)}
      />
      {HIGHLIGHT_CHOICES.map((color) => (
        <button
          key={color}
          type="button"
          role="menuitemradio"
          aria-checked={color === current}
          aria-label={named(text.colorName(color))}
          title={text.colorName(color)}
          style={{ background: `var(--cell-${color})` }}
          className={color === current ? "table-menu-swatch active" : "table-menu-swatch"}
          onClick={() => onPick(color)}
        />
      ))}
    </div>
  );
}
