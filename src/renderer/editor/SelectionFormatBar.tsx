import { useEditorState, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { Bold, Code, Italic, Link2, Strikethrough, Underline } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { boxInSheet, centerFloatingBar, floatingBarTop, scrollParentOf, type FloatingBox } from "./floating-bar.js";
import { ToolbarPopover } from "./ToolbarPopover.js";
import { HighlightFace, HighlightGrid, TextColorFace, TextColorGrid } from "./TextColorChoices.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { editorText } from "./messages/index.js";

/** 글을 고른 영역(서식을 입힐 수 있는 글일 때만). 아니면 null */
function textSelectionBox(editor: Editor, sheet: HTMLElement, viewport: HTMLElement | null): FloatingBox | null {
  const { selection, schema } = editor.state;
  if (!editor.isFocused || !(selection instanceof TextSelection) || selection.empty) return null;
  const bold = schema.marks["bold"];
  if (bold === undefined || !selection.$from.parent.type.allowsMarkType(bold) || !selection.$to.parent.type.allowsMarkType(bold)) return null;
  const domSelection = window.getSelection();
  if (domSelection === null || domSelection.rangeCount === 0) return null;
  const rect = domSelection.getRangeAt(0).getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return boxInSheet(rect, sheet, viewport);
}

/**
 * 글을 고르고 손을 떼면 고른 곳 가운데 위에 자주 쓰는 서식 막대를 띄운다:
 * 굵게 · 기울임 · 밑줄 · 취소선 | 인라인 코드 | 형광 · 글자색 | 링크. 고르는 동안은 숨긴다
 */
export function SelectionFormatBar({
  editor,
  sheetRef,
  readOnly,
  onEditLink,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly readOnly: boolean;
  readonly onEditLink: () => void;
}) {
  const [box, setBox] = useState<FloatingBox | null>(null);
  const [dragging, setDragging] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      highlight: current.isActive("highlight") ? ((current.getAttributes("highlight")["color"] as string | undefined) ?? "yellow") : null,
      color: (current.getAttributes("textStyle")["color"] as string | null | undefined) ?? null,
      link: current.isActive("link"),
    }),
  });

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet === null) return;
    const viewport = scrollParentOf(sheet);
    const update = (): void => setBox(textSelectionBox(editor, sheet, viewport));
    const onPointerDown = (): void => setDragging(true);
    const onPointerUp = (): void => setDragging(false);
    update();
    editor.on("transaction", update);
    editor.on("focus", update);
    editor.on("blur", update);
    viewport?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    editor.view.dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("blur", onPointerUp);
    return () => {
      editor.off("transaction", update);
      editor.off("focus", update);
      editor.off("blur", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      editor.view.dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("blur", onPointerUp);
    };
  }, [editor, sheetRef]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const sheet = sheetRef.current;
    if (bar !== null && sheet !== null && box !== null) centerFloatingBar(bar, sheet, box);
  });

  if (box === null || dragging || readOnly) return null;
  const text = editorText();
  const chain = () => editor.chain().focus();
  const markButton = (label: string, shortcut: string, active: boolean, run: () => void, icon: ReactNode) => (
    <button
      type="button"
      className={active ? "floating-bar-button active" : "floating-bar-button"}
      aria-label={label}
      aria-pressed={active}
      title={`${label} (${shortcutLabel(shortcut)})`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {icon}
    </button>
  );

  return (
    <div ref={barRef} className="floating-bar" role="toolbar" aria-label={text.selectionFormatBar} style={{ top: floatingBarTop(box) }}>
      {markButton(text.bold, "Ctrl+B", state.bold, () => chain().toggleBold().run(), <Bold size={15} aria-hidden />)}
      {markButton(text.italic, "Ctrl+I", state.italic, () => chain().toggleItalic().run(), <Italic size={15} aria-hidden />)}
      {markButton(text.underline, "Ctrl+U", state.underline, () => chain().toggleUnderline().run(), <Underline size={15} aria-hidden />)}
      {markButton(text.strikethrough, "Ctrl+Shift+S", state.strike, () => chain().toggleStrike().run(), <Strikethrough size={15} aria-hidden />)}
      <span className="floating-bar-divider" aria-hidden />
      {markButton(text.inlineCode, "Ctrl+E", state.code, () => chain().toggleCode().run(), <Code size={15} aria-hidden />)}
      <span className="floating-bar-divider" aria-hidden />
      <ToolbarPopover
        label={text.highlight}
        title={`${text.highlight} (${shortcutLabel("Ctrl+Shift+H")})`}
        compact
        buttonClassName="floating-bar-button"
        face={<HighlightFace current={state.highlight} />}
      >
        {(close) => <HighlightGrid editor={editor} current={state.highlight} onDone={close} />}
      </ToolbarPopover>
      <ToolbarPopover label={text.textColor} title={text.textColor} buttonClassName="floating-bar-button" face={<TextColorFace current={state.color} />}>
        {(close) => <TextColorGrid editor={editor} current={state.color} onDone={close} />}
      </ToolbarPopover>
      <span className="floating-bar-divider" aria-hidden />
      {markButton(text.link, "Ctrl+K", state.link, onEditLink, <Link2 size={15} aria-hidden />)}
    </div>
  );
}
