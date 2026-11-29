import type { Editor, FocusPosition } from "@tiptap/core";

/**
 * 편집기로 바로 포커스를 옮긴다. TipTap 의 focus 명령은 DOM 포커스를 한 프레임 늦게 옮겨,
 * 그사이 친 키가 앞서 포커스를 가진 칸(제목·입력창·목록)에 들어간다. 위치는 명령으로 잡고 포커스는 지금 준다.
 */
export function focusEditorNow(editor: Editor, position: FocusPosition = null): void {
  editor.commands.focus(position);
  editor.view.focus();
}
