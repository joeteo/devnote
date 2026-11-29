import { Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Chromium 은 편집 못 하는 인라인 요소(각주 참조, 인라인 수식)가 있는 줄에서 Home·End 로
 * 커서를 옮기지 못한다. 그런 문단에서는 화면 줄의 끝을 직접 찾아 옮긴다.
 */
function hasInlineAtom(view: EditorView): boolean {
  const { $head } = view.state.selection;
  if (!$head.parent.isTextblock) return false;
  let found = false;
  $head.parent.forEach((child) => {
    if (child.isInline && child.isAtom && !child.isText && child.type.name !== "hardBreak") found = true;
  });
  return found;
}

function lineBoundary(view: EditorView, direction: -1 | 1): number {
  const { $head } = view.state.selection;
  const limit = direction < 0 ? $head.start() : $head.end();
  const lineTop = view.coordsAtPos($head.pos, direction).top;
  let pos = $head.pos;
  while (pos !== limit) {
    const next = pos + direction;
    if (Math.abs(view.coordsAtPos(next, -direction).top - lineTop) > 2) break;
    pos = next;
  }
  return pos;
}

function moveToLineBoundary(view: EditorView, direction: -1 | 1, extend: boolean): boolean {
  if (!hasInlineAtom(view)) return false;
  const target = lineBoundary(view, direction);
  const { anchor } = view.state.selection;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, extend ? anchor : target, target)).scrollIntoView());
  return true;
}

export const InlineAtomCaret = Extension.create({
  name: "inlineAtomCaret",
  addKeyboardShortcuts() {
    return {
      Home: () => moveToLineBoundary(this.editor.view, -1, false),
      End: () => moveToLineBoundary(this.editor.view, 1, false),
      "Shift-Home": () => moveToLineBoundary(this.editor.view, -1, true),
      "Shift-End": () => moveToLineBoundary(this.editor.view, 1, true),
    };
  },
});
