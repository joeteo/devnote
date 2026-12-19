import { useEditorState, type Editor } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Asterisk, ChevronDown, Code, Link2, List, ListChecks, ListOrdered, Omega, Plus, Subscript, Superscript } from "lucide-react";
import { insertableBlocks } from "./block-catalog.js";
import { BlockMenuRow } from "./BlockMenuRow.js";
import { insertBlockAtCursor } from "./slash-command.js";
import type { BlockAlignment } from "./extensions.js";
import { useEffect, type ReactNode } from "react";
import {
  BLOCK_STYLES,
  HIGHLIGHT_CHOICES,
  TEXT_COLORS,
} from "./text-format.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { ToolbarPopover } from "./ToolbarPopover.js";
import { NumberingPanel } from "./NumberingPanel.js";
import { SymbolPanel } from "./SymbolPanel.js";
import { orderedListAt } from "./list-start.js";
import { editorText } from "./messages/index.js";

interface EditorToolbarProps {
  readonly editor: Editor;
  /** 링크 입력창(Ctrl+K)을 연다 */
  readonly onEditLink: () => void;
  /** 번호 매기기 선택판. 우클릭 메뉴·명령 팔레트에서도 연다 */
  readonly numberingOpen: boolean;
  readonly onNumberingOpenChange: (open: boolean) => void;
}

interface ToolbarButtonProps {
  readonly label: string;
  readonly shortcut?: string;
  readonly active: boolean;
  readonly onRun: () => void;
  readonly children: ReactNode;
}

function ToolbarButton({ label, shortcut, active, onRun, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      className={active ? "toolbar-button active" : "toolbar-button"}
      aria-label={label}
      aria-pressed={active}
      title={shortcut === undefined ? label : `${label} (${shortcutLabel(shortcut)})`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onRun}
    >
      {children}
    </button>
  );
}

const ALIGN_CHOICES: readonly { readonly label: "alignLeft" | "alignCenter" | "alignRight"; readonly align: BlockAlignment | null; readonly shortcut: string; readonly icon: ReactNode }[] = [
  { label: "alignLeft", align: null, shortcut: "Ctrl+Shift+L", icon: <AlignLeft size={15} aria-hidden /> },
  { label: "alignCenter", align: "center", shortcut: "Ctrl+Shift+E", icon: <AlignCenter size={15} aria-hidden /> },
  { label: "alignRight", align: "right", shortcut: "Ctrl+Shift+R", icon: <AlignRight size={15} aria-hidden /> },
];

const Divider = () => <span className="toolbar-divider" aria-hidden />;

export function EditorToolbar({ editor, onEditLink, numberingOpen, onNumberingOpenChange }: EditorToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle = current.getAttributes("textStyle");
      const highlight = current.getAttributes("highlight");
      const numbered = orderedListAt(current.state);
      return {
        headingLevel: ([2, 3, 4] as const).find((level) => current.isActive("heading", { level })) ?? null,
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        code: current.isActive("code"),
        superscript: current.isActive("superscript"),
        subscript: current.isActive("subscript"),
        align: ((current.isActive("table")
          ? current.getAttributes("tableCell")["align"] ?? current.getAttributes("tableHeader")["align"]
          : current.getAttributes("paragraph")["align"] ?? current.getAttributes("heading")["align"]) as BlockAlignment | null | undefined) ?? null,
        inList: current.isActive("listItem") || current.isActive("taskItem"),
        highlight: current.isActive("highlight") ? (highlight["color"] as string | undefined) ?? "yellow" : null,
        color: (textStyle["color"] as string | null | undefined) ?? null,
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        listStart: numbered?.start ?? null,
        listContinued: numbered?.continued ?? null,
        taskList: current.isActive("taskList"),
        link: current.isActive("link"),
      };
    },
  });

  // 번호 목록 밖으로 나가면 열어 달라던 선택판도 접는다(다시 들어갈 때 저절로 열리지 않게)
  useEffect(() => {
    if (numberingOpen && state.listStart === null) onNumberingOpenChange(false);
  }, [numberingOpen, state.listStart, onNumberingOpenChange]);

  const text = editorText();
  const chain = () => editor.chain().focus();
  const blockStyle = BLOCK_STYLES.find((style) => style.level === state.headingLevel) ?? BLOCK_STYLES[BLOCK_STYLES.length - 1];

  return (
    <div className="editor-toolbar" role="toolbar" aria-label={text.formattingToolbar}>
      <div className="block-style-group" role="radiogroup" aria-label={text.textStyle}>
        {BLOCK_STYLES.map((style) => (
          <button
            key={style.label}
            type="button"
            role="radio"
            aria-checked={style === blockStyle}
            aria-label={text[style.label]}
            className={style === blockStyle ? "block-style-button active" : "block-style-button"}
            title={`${text[style.label]} (${shortcutLabel(style.shortcut)})`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (style.level === null) chain().setParagraph().run();
              else chain().setHeading({ level: style.level }).run();
            }}
          >
            {text[style.buttonLabel]}
          </button>
        ))}
      </div>
      <Divider />

      <ToolbarButton label={text.bold} shortcut="Ctrl+B" active={state.bold} onRun={() => chain().toggleBold().run()}>
        <strong>B</strong>
      </ToolbarButton>
      <ToolbarButton label={text.italic} shortcut="Ctrl+I" active={state.italic} onRun={() => chain().toggleItalic().run()}>
        <em>I</em>
      </ToolbarButton>
      <ToolbarButton label={text.underline} shortcut="Ctrl+U" active={state.underline} onRun={() => chain().toggleUnderline().run()}>
        <u>U</u>
      </ToolbarButton>
      <ToolbarButton label={text.strikethrough} shortcut="Ctrl+Shift+S" active={state.strike} onRun={() => chain().toggleStrike().run()}>
        <s>S</s>
      </ToolbarButton>
      <ToolbarButton label={text.inlineCode} shortcut="Ctrl+E" active={state.code} onRun={() => chain().toggleCode().run()}>
        <Code size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label={text.superscript} shortcut="Ctrl+Shift+." active={state.superscript} onRun={() => chain().toggleSuperscript().run()}>
        <Superscript size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label={text.subscript} shortcut="Ctrl+." active={state.subscript} onRun={() => chain().toggleSubscript().run()}>
        <Subscript size={15} aria-hidden />
      </ToolbarButton>
      <Divider />

      <ToolbarPopover
        label={text.highlight}
        title={`${text.highlight} (${shortcutLabel("Ctrl+Shift+H")})`}
        compact
        face={
          <span className="toolbar-select">
            {state.highlight === null ? <span className="highlight-face none" /> : <span className="highlight-face" style={{ background: `var(--mark-${state.highlight})` }}>A</span>}
            <ChevronDown size={11} aria-hidden />
          </span>
        }
      >
        {(close) => (
          <div className="color-grid">
            <button
              type="button"
              className={state.highlight === null ? "swatch-button active" : "swatch-button"}
              aria-label={text.noHighlight}
              title={text.none}
              onClick={() => {
                chain().unsetHighlight().run();
                close();
              }}
            >
              <span className="color-chip none" />
            </button>
            {HIGHLIGHT_CHOICES.map((color) => (
              <button
                key={color}
                type="button"
                className={color === state.highlight ? "swatch-button active" : "swatch-button"}
                aria-label={text.highlightNamed(text.colorName(color))}
                title={text.colorName(color)}
                onClick={() => {
                  chain().setHighlight({ color }).run();
                  close();
                }}
              >
                <span className="color-chip" style={{ background: `var(--mark-${color})` }}>A</span>
              </button>
            ))}
          </div>
        )}
      </ToolbarPopover>
      <ToolbarPopover
        label={text.textColor}
        title={text.textColor}
        face={
          <span className="toolbar-select">
            <span className="text-color-face" style={state.color === null ? undefined : { color: state.color }}>A</span>
            <ChevronDown size={11} aria-hidden />
          </span>
        }
      >
        {(close) => (
          <div className="color-grid">
            <button
              type="button"
              className={state.color === null ? "swatch-button active" : "swatch-button"}
              aria-label={text.defaultColor}
              title={text.defaultColor}
              onClick={() => {
                chain().setTextColor(null).run();
                close();
              }}
            >
              <span className="color-chip default">A</span>
            </button>
            {TEXT_COLORS.map((choice) => (
              <button
                key={choice.value}
                type="button"
                className={choice.value === state.color ? "swatch-button active" : "swatch-button"}
                aria-label={text.colorName(choice.color)}
                title={text.colorName(choice.color)}
                onClick={() => {
                  chain().setTextColor(choice.value).run();
                  close();
                }}
              >
                <span className="color-chip" style={{ color: choice.value }}>A</span>
              </button>
            ))}
          </div>
        )}
      </ToolbarPopover>
      <Divider />

      <ToolbarPopover
        label={text.alignment}
        title={text.alignment}
        compact
        face={
          <span className="toolbar-select">
            {(ALIGN_CHOICES.find((choice) => choice.align === state.align) ?? ALIGN_CHOICES[0])?.icon}
            <ChevronDown size={11} aria-hidden />
          </span>
        }
      >
        {(close) => (
          <div className="swatch-row">
            {ALIGN_CHOICES.map((choice) => (
              <button
                key={choice.label}
                type="button"
                className={choice.align === state.align ? "toolbar-button active" : "toolbar-button"}
                aria-label={text[choice.label]}
                title={state.inList ? text.alignmentInListDisabled : `${text[choice.label]} (${shortcutLabel(choice.shortcut)})`}
                disabled={state.inList}
                onClick={() => {
                  chain().setBlockAlign(choice.align).run();
                  close();
                }}
              >
                {choice.icon}
              </button>
            ))}
          </div>
        )}
      </ToolbarPopover>
      <Divider />

      <ToolbarButton label={text.bulletedList} shortcut="Ctrl+Shift+8" active={state.bulletList} onRun={() => chain().toggleBulletList().run()}>
        <List size={15} aria-hidden />
      </ToolbarButton>
      <span className="toolbar-split">
        <ToolbarButton label={text.numberedList} shortcut="Ctrl+Shift+7" active={state.orderedList} onRun={() => chain().toggleOrderedList().run()}>
          <ListOrdered size={15} aria-hidden />
        </ToolbarButton>
        <ToolbarPopover
          label={text.numbering}
          title={state.listStart === null ? text.numberingOutsideList : text.numbering}
          buttonClassName="toolbar-button toolbar-split-arrow"
          disabled={state.listStart === null}
          open={numberingOpen && state.listStart !== null}
          onOpenChange={onNumberingOpenChange}
          face={<ChevronDown size={11} aria-hidden />}
        >
          {(close) => <NumberingPanel editor={editor} start={state.listStart ?? 1} continued={state.listContinued} close={close} />}
        </ToolbarPopover>
      </span>
      <ToolbarButton label={text.todoList} shortcut="Ctrl+Shift+9" active={state.taskList} onRun={() => chain().toggleTaskList().run()}>
        <ListChecks size={15} aria-hidden />
      </ToolbarButton>
      <Divider />

      <ToolbarButton label={text.link} shortcut="Ctrl+K" active={state.link} onRun={onEditLink}>
        <Link2 size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label={text.footnote} shortcut="Ctrl+Alt+F" active={false} onRun={() => chain().insertFootnote().run()}>
        <Asterisk size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarPopover label={text.symbols} title={text.symbols} alignEnd face={<Omega size={15} aria-hidden />}>
        {(close) => <SymbolPanel editor={editor} close={close} />}
      </ToolbarPopover>
      <Divider />

      <ToolbarPopover
        label={text.insert}
        title={`${text.insert} (/)`}
        buttonClassName="toolbar-insert"
        alignEnd
        face={
          <>
            <Plus size={14} aria-hidden />
            {text.insert}
          </>
        }
      >
        {(close) => (
          <div className="insert-menu" role="menu" aria-label={text.insert}>
            {insertableBlocks(editor).map((item) => (
              <BlockMenuRow
                key={item.id}
                item={item}
                role="menuitem"
                onPick={() => {
                  close();
                  insertBlockAtCursor(editor, item);
                }}
              />
            ))}
          </div>
        )}
      </ToolbarPopover>
    </div>
  );
}
