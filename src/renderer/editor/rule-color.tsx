import { InputRule, type Editor } from "@tiptap/core";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import { NodeSelection } from "@tiptap/pm/state";
import { Palette, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { editorText } from "./messages/index.js";
import { TEXT_COLORS, type HighlightColor } from "./text-format.js";

function ruleColorOf(value: string | null): HighlightColor | null {
  return HIGHLIGHT_COLORS.find((color) => color === value) ?? null;
}

/** 구분선. 색은 글자색 팔레트의 이름으로 data-color 에 둔다(설계서 4절) */
export const ColoredRule = HorizontalRule.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => ruleColorOf(element.getAttribute("data-color")),
        renderHTML: (attributes) => (attributes.color === null ? {} : { "data-color": attributes.color }),
      },
    };
  },
  /** 줄에 ---·***·___ 만 두고 Enter 를 치면 메뉴로 넣을 때와 같게 넣는다 */
  addInputRules() {
    return [
      new InputRule({
        find: /^(?:---|\*\*\*|___)\n$/,
        handler: ({ range, chain }) => {
          chain().deleteRange(range).setHorizontalRule().run();
        },
      }),
    ];
  },
});

interface RuleSpot {
  readonly pos: number;
  readonly color: HighlightColor | null;
  /** 시트 안에서 선의 오른쪽 끝 */
  readonly top: number;
  readonly right: number;
}

/** 고른 구분선. 구분선이 아니면 null */
function selectedRule(editor: Editor, sheet: HTMLElement): RuleSpot | null {
  const selection = editor.state.selection;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "horizontalRule") return null;
  const dom = editor.view.nodeDOM(selection.from);
  if (!(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  const sheetRect = sheet.getBoundingClientRect();
  return { pos: selection.from, color: ruleColorOf(selection.node.attrs.color as string | null), top: rect.top - sheetRect.top, right: rect.right - sheetRect.left };
}

/** 구분선을 고르면 그 위 오른쪽에 색·삭제 단추가 뜬다. 우클릭 "선 색" 은 openRequest 를 올려 팔레트를 바로 연다 */
export function RuleActions({
  editor,
  sheetRef,
  openRequest,
  readOnly,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly openRequest: number;
  readonly readOnly: boolean;
}) {
  const [spot, setSpot] = useState<RuleSpot | null>(null);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = (): void => {
      const sheet = sheetRef.current;
      const next = sheet === null ? null : selectedRule(editor, sheet);
      setSpot(next);
      if (next === null) setOpen(false);
    };
    update();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor, sheetRef]);

  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent): void => {
      if (!(event.target instanceof Node) || rootRef.current?.contains(event.target) !== true) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  if (spot === null || readOnly) return null;
  const text = editorText();
  const apply = (color: HighlightColor | null): void => {
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.setNodeAttribute(spot.pos, "color", color);
        tr.setSelection(NodeSelection.create(tr.doc, spot.pos));
        return true;
      })
      .run();
    setOpen(false);
  };
  const remove = (): void => {
    editor.chain().focus().deleteRange({ from: spot.pos, to: spot.pos + 1 }).run();
  };
  return (
    <div ref={rootRef} className="rule-actions" style={{ top: spot.top, left: spot.right }}>
      <button
        type="button"
        className="rule-action-button"
        aria-label={text.lineColor}
        title={text.lineColor}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((current) => !current)}
      >
        <Palette size={14} aria-hidden />
      </button>
      <button
        type="button"
        className="rule-action-button"
        aria-label={text.deleteDivider}
        title={text.deleteDivider}
        onMouseDown={(event) => event.preventDefault()}
        onClick={remove}
      >
        <Trash2 size={14} aria-hidden />
      </button>
      {open && (
        <div className="toolbar-panel end rule-color-panel" onMouseDown={(event) => event.preventDefault()}>
          <div className="color-grid">
            <button
              type="button"
              className={spot.color === null ? "swatch-button active" : "swatch-button"}
              aria-label={text.defaultColor}
              title={text.defaultColor}
              onClick={() => apply(null)}
            >
              <span className="rule-chip" />
            </button>
            {TEXT_COLORS.map((choice) => (
              <button
                key={choice.color}
                type="button"
                className={choice.color === spot.color ? "swatch-button active" : "swatch-button"}
                aria-label={text.colorName(choice.color)}
                title={text.colorName(choice.color)}
                onClick={() => apply(choice.color)}
              >
                <span className="rule-chip" style={{ background: choice.value }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
