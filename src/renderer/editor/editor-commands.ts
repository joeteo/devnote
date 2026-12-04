import type { Editor } from "@tiptap/core";
import { useEffect } from "react";
import { registerCommand, type AppCommand } from "../shell/commands.js";
import { BLOCK_CATALOG } from "./block-catalog.js";
import { BLOCK_STYLES } from "./text-format.js";

interface EditorCommandHooks {
  /** 링크 입력창을 연다(Ctrl+K) */
  readonly editLink: () => void;
}

/**
 * 편집기 기능을 명령 팔레트에 올린다. 단축키는 편집기 확장이 받으므로 여기서는 이름·단축키 표시와 실행만 맡는다.
 * 편집기가 떠 있는 동안만 등록된다.
 */
export function useEditorCommands(editor: Editor, hooks: EditorCommandHooks): void {
  useEffect(() => {
    // 팔레트에서 실행하면 초점이 팔레트에 있다. 편집기로 바로 옮겨 이어 치는 키가 편집기로 가게 한다
    const chain = () => {
      editor.view.focus();
      return editor.chain().focus();
    };
    const list: AppCommand[] = [
      ...BLOCK_STYLES.map((style, index) => ({
        id: `format.style.${index}`,
        title: `문단 스타일: ${style.name}`,
        shortcut: style.shortcut,
        run: () => (style.level === null ? chain().setParagraph().run() : chain().setHeading({ level: style.level }).run()),
      })),
      { id: "format.bold", title: "굵게", shortcut: "Ctrl+B", run: () => chain().toggleBold().run() },
      { id: "format.italic", title: "기울임", shortcut: "Ctrl+I", run: () => chain().toggleItalic().run() },
      { id: "format.underline", title: "밑줄", shortcut: "Ctrl+U", run: () => chain().toggleUnderline().run() },
      { id: "format.strike", title: "취소선", shortcut: "Ctrl+Shift+S", run: () => chain().toggleStrike().run() },
      { id: "format.code", title: "인라인 코드", shortcut: "Ctrl+E", run: () => chain().toggleCode().run() },
      { id: "format.superscript", title: "위첨자", shortcut: "Ctrl+Shift+=", run: () => chain().toggleSuperscript().run() },
      { id: "format.subscript", title: "아래첨자", shortcut: "Ctrl+=", run: () => chain().toggleSubscript().run() },
      { id: "format.highlight", title: "형광", shortcut: "Ctrl+Shift+H", run: () => chain().toggleHighlight({ color: "yellow" }).run() },
      { id: "format.alignLeft", title: "왼쪽 정렬", shortcut: "Ctrl+Shift+L", run: () => chain().setBlockAlign(null).run() },
      { id: "format.alignCenter", title: "가운데 정렬", shortcut: "Ctrl+Shift+E", run: () => chain().setBlockAlign("center").run() },
      { id: "format.alignRight", title: "오른쪽 정렬", shortcut: "Ctrl+Shift+R", run: () => chain().setBlockAlign("right").run() },
      { id: "list.bullet", title: "불릿 목록", shortcut: "Ctrl+Shift+8", run: () => chain().toggleBulletList().run() },
      { id: "list.ordered", title: "번호 목록", shortcut: "Ctrl+Shift+7", run: () => chain().toggleOrderedList().run() },
      { id: "list.task", title: "체크박스 목록", shortcut: "Ctrl+Shift+9", run: () => chain().toggleTaskList().run() },
      { id: "insert.link", title: "링크", shortcut: "Ctrl+K", run: hooks.editLink },
      { id: "edit.copyMarkdown", title: "마크다운으로 복사", shortcut: "Ctrl+Shift+C", run: () => editor.commands.copyAsMarkdown() },
      // 삽입 메뉴의 단축키 안내를 그대로 보인다. 이미지의 Ctrl+V 는 "캡처 붙여넣기" 라 이 명령(파일 고르기)의 키가 아니다
      ...BLOCK_CATALOG.map((item) => ({
        id: `insert.block.${item.id}`,
        title: `넣기: ${item.name}`,
        ...(item.hint === undefined || item.hint === "Ctrl+V" ? {} : { shortcut: item.hint }),
        run: () => item.insert(chain()),
      })),
    ].map((command) => ({ ...command, handledElsewhere: true }));
    const unregister = list.map(registerCommand);
    return () => {
      for (const stop of unregister) stop();
    };
  }, [editor, hooks.editLink]);
}
