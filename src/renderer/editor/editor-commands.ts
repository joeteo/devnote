import type { Editor } from "@tiptap/core";
import { useEffect } from "react";
import { registerCommand, type AppCommand } from "../shell/commands.js";
import { blockCatalog } from "./block-catalog.js";
import { editorText } from "./messages/index.js";
import { BLOCK_STYLES } from "./text-format.js";

interface EditorCommandHooks {
  /** 링크 입력창을 연다(Ctrl+K) */
  readonly editLink: () => void;
  /** 번호 매기기 선택판을 연다(번호 목록 안에서만) */
  readonly openNumbering: () => void;
}

/**
 * 편집기 기능을 명령 팔레트에 올린다. 단축키는 편집기 확장이 받으므로 여기서는 이름·단축키 표시와 실행만 맡는다.
 * 작업 중인 칸(active)의 편집기가 떠 있는 동안만 등록된다.
 */
export function useEditorCommands(editor: Editor, hooks: EditorCommandHooks, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    // 팔레트에서 실행하면 초점이 팔레트에 있다. 편집기로 바로 옮겨 이어 치는 키가 편집기로 가게 한다
    const chain = () => {
      editor.view.focus();
      return editor.chain().focus();
    };
    const text = editorText();
    const list: AppCommand[] = [
      ...BLOCK_STYLES.map((style, index) => ({
        id: `format.style.${index}`,
        title: text.textStyleCommand(text[style.label]),
        shortcut: style.shortcut,
        run: () => (style.level === null ? chain().setParagraph().run() : chain().setHeading({ level: style.level }).run()),
      })),
      { id: "format.bold", title: text.bold, shortcut: "Ctrl+B", run: () => chain().toggleBold().run() },
      { id: "format.italic", title: text.italic, shortcut: "Ctrl+I", run: () => chain().toggleItalic().run() },
      { id: "format.underline", title: text.underline, shortcut: "Ctrl+U", run: () => chain().toggleUnderline().run() },
      { id: "format.strike", title: text.strikethrough, shortcut: "Ctrl+Shift+S", run: () => chain().toggleStrike().run() },
      { id: "format.code", title: text.inlineCode, shortcut: "Ctrl+E", run: () => chain().toggleCode().run() },
      { id: "format.superscript", title: text.superscript, shortcut: "Ctrl+Shift+.", run: () => chain().toggleSuperscript().run() },
      { id: "format.subscript", title: text.subscript, shortcut: "Ctrl+.", run: () => chain().toggleSubscript().run() },
      { id: "format.highlight", title: text.highlight, shortcut: "Ctrl+Shift+H", run: () => chain().toggleHighlight({ color: "yellow" }).run() },
      { id: "format.alignLeft", title: text.alignLeft, shortcut: "Ctrl+Shift+L", run: () => chain().setBlockAlign(null).run() },
      { id: "format.alignCenter", title: text.alignCenter, shortcut: "Ctrl+Shift+E", run: () => chain().setBlockAlign("center").run() },
      { id: "format.alignRight", title: text.alignRight, shortcut: "Ctrl+Shift+R", run: () => chain().setBlockAlign("right").run() },
      { id: "list.bullet", title: text.bulletedList, shortcut: "Ctrl+Shift+8", run: () => chain().toggleBulletList().run() },
      { id: "list.ordered", title: text.numberedList, shortcut: "Ctrl+Shift+7", run: () => chain().toggleOrderedList().run() },
      { id: "list.task", title: text.todoList, shortcut: "Ctrl+Shift+9", run: () => chain().toggleTaskList().run() },
      { id: "list.continueNumbering", title: text.continueNumbering, run: () => chain().continuePreviousList().run() },
      { id: "list.setStart", title: text.setListStart, run: hooks.openNumbering },
      { id: "insert.link", title: text.link, shortcut: "Ctrl+K", run: hooks.editLink },
      { id: "edit.copyMarkdown", title: text.copyAsMarkdown, shortcut: "Ctrl+Shift+C", run: () => editor.commands.copyAsMarkdown() },
      // 삽입 메뉴의 단축키 안내를 그대로 보인다. 이미지의 Ctrl+V 는 "캡처 붙여넣기" 라 이 명령(파일 고르기)의 키가 아니다
      ...blockCatalog().map((item) => ({
        id: `insert.block.${item.id}`,
        title: text.insertCommand(item.name),
        ...(item.hint === undefined || item.hint === "Ctrl+V" ? {} : { shortcut: item.hint }),
        ...(item.available === undefined ? {} : { available: () => item.available?.(editor) ?? true }),
        run: () => item.insert(chain()),
      })),
    ].map((command) => ({ ...command, handledElsewhere: true }));
    const unregister = list.map(registerCommand);
    return () => {
      for (const stop of unregister) stop();
    };
  }, [editor, hooks.editLink, hooks.openNumbering, active]);
}
