import { useEditorState, type Editor } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, Code, Link2, List, ListChecks, ListOrdered, Plus, Superscript } from "lucide-react";
import { openBlockMenu } from "./slash-command.js";
import type { BlockAlignment } from "./extensions.js";
import type { ReactNode } from "react";
import {
  BLOCK_STYLES,
  HIGHLIGHT_CHOICES,
  TEXT_COLOR_NAME_FOR_DEFAULT,
  TEXT_COLOR_ROWS,
} from "./text-format.js";
import { ToolbarPopover } from "./ToolbarPopover.js";

interface EditorToolbarProps {
  readonly editor: Editor;
  /** 링크 입력창(Ctrl+K)을 연다 */
  readonly onEditLink: () => void;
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

const ALIGN_CHOICES: readonly { readonly name: string; readonly align: BlockAlignment | null; readonly shortcut: string; readonly icon: ReactNode }[] = [
  { name: "왼쪽 정렬", align: null, shortcut: "Ctrl+Shift+L", icon: <AlignLeft size={15} aria-hidden /> },
  { name: "가운데 정렬", align: "center", shortcut: "Ctrl+Shift+E", icon: <AlignCenter size={15} aria-hidden /> },
  { name: "오른쪽 정렬", align: "right", shortcut: "Ctrl+Shift+R", icon: <AlignRight size={15} aria-hidden /> },
];

/** 형광 버튼 상자 안의 A. 글꼴 글자는 배율에 따라 상자 가운데에서 밀려서, 굵은 글꼴 A 모양을 면으로 그린다. */
const LetterA = ({ size }: { readonly size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path fillRule="evenodd" d="M9.7 3.5h4.6l6.2 17h-3.9l-1.3-3.7H8.7l-1.3 3.7H3.5zm.1 10.1h4.4L12 7.2z" />
  </svg>
);

const Divider = () => <span className="toolbar-divider" aria-hidden />;

export function EditorToolbar({ editor, onEditLink }: EditorToolbarProps) {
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
        code: current.isActive("code"),
        align: ((current.isActive("table")
          ? current.getAttributes("tableCell")["align"] ?? current.getAttributes("tableHeader")["align"]
          : current.getAttributes("paragraph")["align"] ?? current.getAttributes("heading")["align"]) as BlockAlignment | null | undefined) ?? null,
        inList: current.isActive("listItem") || current.isActive("taskItem"),
        highlight: current.isActive("highlight") ? (highlight["color"] as string | undefined) ?? "yellow" : null,
        color: (textStyle["color"] as string | null | undefined) ?? null,
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        taskList: current.isActive("taskList"),
        link: current.isActive("link"),
      };
    },
  });

  const chain = () => editor.chain().focus();
  const blockStyle = BLOCK_STYLES.find((style) => style.level === state.headingLevel) ?? BLOCK_STYLES[BLOCK_STYLES.length - 1];

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="서식">
      <div className="block-style-group" role="radiogroup" aria-label="문단 스타일">
        {BLOCK_STYLES.map((style) => (
          <button
            key={style.name}
            type="button"
            role="radio"
            aria-checked={style === blockStyle}
            className={style === blockStyle ? "block-style-button active" : "block-style-button"}
            title={`${style.name} (${style.shortcut})`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (style.level === null) chain().setParagraph().run();
              else chain().setHeading({ level: style.level }).run();
            }}
          >
            {style.name}
          </button>
        ))}
      </div>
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
      <ToolbarButton label="인라인 코드" shortcut="Ctrl+E" active={state.code} onRun={() => chain().toggleCode().run()}>
        <Code size={15} aria-hidden />
      </ToolbarButton>
      <Divider />

      <ToolbarPopover
        label="형광"
        title="형광 (Ctrl+Shift+H)"
        compact
        face={
          <span className="toolbar-select">
            <span className="highlight-face" data-color={state.highlight ?? undefined}>
              <LetterA size={13} />
            </span>
            <ChevronDown size={11} aria-hidden />
          </span>
        }
      >
        {(close) => (
          <div className="swatch-row">
            <button
              type="button"
              className={state.highlight === null ? "swatch-button active" : "swatch-button"}
              aria-label="형광 없음"
              title="없음"
              onClick={() => {
                chain().unsetHighlight().run();
                close();
              }}
            >
              <span className="swatch none" />
            </button>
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
              className={state.color === null ? "swatch-button active" : "swatch-button"}
              aria-label="기본색"
              title="기본색"
              onClick={() => {
                chain().setTextColor(null).run();
                close();
              }}
            >
              <span className="swatch default-text" />
            </button>
            {TEXT_COLOR_ROWS.flat()
              .filter((choice) => choice.name !== TEXT_COLOR_NAME_FOR_DEFAULT)
              .map((choice) => (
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

      <ToolbarPopover
        label="정렬"
        title="정렬"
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
                key={choice.name}
                type="button"
                className={choice.align === state.align ? "toolbar-button active" : "toolbar-button"}
                aria-label={choice.name}
                title={state.inList ? "목록 안에서는 정렬할 수 없습니다" : `${choice.name} (${choice.shortcut})`}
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

      <ToolbarButton label="불릿 목록" shortcut="Ctrl+Shift+8" active={state.bulletList} onRun={() => chain().toggleBulletList().run()}>
        <List size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="번호 목록" shortcut="Ctrl+Shift+7" active={state.orderedList} onRun={() => chain().toggleOrderedList().run()}>
        <ListOrdered size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="체크박스 목록" shortcut="Ctrl+Shift+9" active={state.taskList} onRun={() => chain().toggleTaskList().run()}>
        <ListChecks size={15} aria-hidden />
      </ToolbarButton>
      <Divider />

      <ToolbarButton label="링크" shortcut="Ctrl+K" active={state.link} onRun={onEditLink}>
        <Link2 size={15} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="각주" shortcut="Ctrl+Alt+F" active={false} onRun={() => chain().insertFootnote().run()}>
        <Superscript size={15} aria-hidden />
      </ToolbarButton>
      <Divider />

      <button
        type="button"
        className="toolbar-insert"
        title="삽입 (/)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openBlockMenu(editor)}
      >
        <Plus size={14} aria-hidden />
        삽입
      </button>
    </div>
  );
}
