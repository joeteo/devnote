import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, List, ListChecks, ListOrdered } from "lucide-react";
import type { ReactNode } from "react";
import {
  BLOCK_STYLES,
  DEFAULT_FONT_SIZE,
  FONT_CHOICES,
  FONT_SIZES,
  HIGHLIGHT_CHOICES,
  TEXT_COLOR_ROWS,
} from "./text-format.js";
import { ToolbarPopover } from "./ToolbarPopover.js";

interface EditorToolbarProps {
  readonly editor: Editor;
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
      title={shortcut === undefined ? label : `${label} (${shortcut})`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onRun}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="toolbar-divider" aria-hidden />;

export function EditorToolbar({ editor }: EditorToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle = current.getAttributes("textStyle");
      const highlight = current.getAttributes("highlight");
      return {
        headingLevel: ([2, 3, 4] as const).find((level) => current.isActive("heading", { level })) ?? null,
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        highlight: current.isActive("highlight") ? (highlight["color"] as string | undefined) ?? "yellow" : null,
        color: (textStyle["color"] as string | null | undefined) ?? null,
        fontFamily: (textStyle["fontFamily"] as string | null | undefined) ?? null,
        fontSize: (textStyle["fontSize"] as string | null | undefined) ?? null,
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        taskList: current.isActive("taskList"),
      };
    },
  });

  const chain = () => editor.chain().focus();
  const blockStyle = BLOCK_STYLES.find((style) => style.level === state.headingLevel) ?? BLOCK_STYLES[BLOCK_STYLES.length - 1];
  const fontName = FONT_CHOICES.find((choice) => choice.family === state.fontFamily)?.name ?? FONT_CHOICES[0]?.name;
  const fontSize = state.fontSize === null ? DEFAULT_FONT_SIZE : Number.parseInt(state.fontSize, 10);

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="서식">
      <ToolbarPopover
        label="문단 스타일"
        title="문단 스타일"
        face={<span className="toolbar-select block-style-face">{blockStyle?.name}<ChevronDown size={11} aria-hidden /></span>}
      >
        {(close) =>
          BLOCK_STYLES.map((style) => (
            <button
              key={style.name}
              type="button"
              role="menuitemradio"
              aria-checked={style === blockStyle}
              className={style === blockStyle ? "panel-option block-style-option active" : "panel-option block-style-option"}
              data-level={style.level ?? "body"}
              onClick={() => {
                if (style.level === null) chain().setParagraph().run();
                else chain().setHeading({ level: style.level }).run();
                close();
              }}
            >
              <span>{style.name}</span>
              <kbd>{style.shortcut}</kbd>
            </button>
          ))
        }
      </ToolbarPopover>
      <Divider />

      <ToolbarPopover
        label="글꼴"
        title="글꼴"
        face={<span className="toolbar-select">{fontName}<ChevronDown size={11} aria-hidden /></span>}
      >
        {(close) =>
          FONT_CHOICES.map((choice) => (
            <button
              key={choice.name}
              type="button"
              className={choice.family === state.fontFamily ? "panel-option active" : "panel-option"}
              style={{ fontFamily: choice.family ?? "var(--font-body)" }}
              onClick={() => {
                chain().setFontFamily(choice.family).run();
                close();
              }}
            >
              {choice.name}
            </button>
          ))
        }
      </ToolbarPopover>
      <ToolbarPopover
        label="글자 크기"
        title="글자 크기"
        face={<span className="toolbar-select">{fontSize}<ChevronDown size={11} aria-hidden /></span>}
      >
        {(close) =>
          FONT_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              className={size === fontSize ? "panel-option active" : "panel-option"}
              onClick={() => {
                chain().setFontSize(size === DEFAULT_FONT_SIZE ? null : `${size}px`).run();
                close();
              }}
            >
              {size}
            </button>
          ))
        }
      </ToolbarPopover>
      <Divider />

      <ToolbarButton label="굵게" shortcut="Ctrl+B" active={state.bold} onRun={() => chain().toggleBold().run()}>
        <strong>B</strong>
      </ToolbarButton>
      <ToolbarButton label="기울임" shortcut="Ctrl+I" active={state.italic} onRun={() => chain().toggleItalic().run()}>
        <em>I</em>
      </ToolbarButton>
      <ToolbarButton label="밑줄" shortcut="Ctrl+U" active={state.underline} onRun={() => chain().toggleUnderline().run()}>
        <u>U</u>
      </ToolbarButton>
      <ToolbarButton label="취소선" shortcut="Ctrl+Shift+S" active={state.strike} onRun={() => chain().toggleStrike().run()}>
        <s>S</s>
      </ToolbarButton>
      <Divider />

      <ToolbarPopover
        label="형광"
        title="형광 (Ctrl+Shift+H)"
        face={
          <span className="toolbar-select">
            <span className="swatch highlight" data-color={state.highlight ?? "yellow"} />
            <ChevronDown size={11} aria-hidden />
          </span>
        }
      >
        {(close) => (
          <div className="swatch-row">
            {HIGHLIGHT_CHOICES.map((choice) => (
              <button
                key={choice.color}
                type="button"
                className={choice.color === state.highlight ? "swatch-button active" : "swatch-button"}
                aria-label={`형광 ${choice.name}`}
                title={choice.name}
                onClick={() => {
                  chain().setHighlight({ color: choice.color }).run();
                  close();
                }}
              >
                <span className="swatch highlight" data-color={choice.color} />
              </button>
            ))}
            <button
              type="button"
              className="panel-option compact"
              onClick={() => {
                chain().unsetHighlight().run();
                close();
              }}
            >
              없음
            </button>
          </div>
        )}
      </ToolbarPopover>
      <ToolbarPopover
        label="글자색"
        title="글자색"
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
              className="panel-option compact wide"
              onClick={() => {
                chain().setTextColor(null).run();
                close();
              }}
            >
              기본색
            </button>
            {TEXT_COLOR_ROWS.flat().map((choice) => (
              <button
                key={choice.value}
                type="button"
                className={choice.value === state.color ? "swatch-button active" : "swatch-button"}
                aria-label={choice.name}
                title={choice.name}
                onClick={() => {
                  chain().setTextColor(choice.value).run();
                  close();
                }}
              >
                <span className="swatch" style={{ background: choice.value }} />
              </button>
            ))}
          </div>
        )}
      </ToolbarPopover>
      <Divider />

      <ToolbarButton label="불릿 목록" shortcut="Ctrl+Shift+8" active={state.bulletList} onRun={() => chain().toggleBulletList().run()}>
        <List size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="번호 목록" shortcut="Ctrl+Shift+7" active={state.orderedList} onRun={() => chain().toggleOrderedList().run()}>
        <ListOrdered size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="체크박스 목록" shortcut="Ctrl+Shift+9" active={state.taskList} onRun={() => chain().toggleTaskList().run()}>
        <ListChecks size={15} aria-hidden />
      </ToolbarButton>
    </div>
  );
}
