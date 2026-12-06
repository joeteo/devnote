import { useEffect } from "react";
import { revealNote } from "../tree/tree-actions.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { registerCommand } from "./commands.js";
import { shellText } from "./messages/index.js";
import { useWorkspaceStore } from "./workspace-store.js";

/** 뒤로(-1)·앞으로(1). 지워진 노트는 건너뛰고, 간 노트를 트리에서 펼쳐 골라 둔다 */
function navigate(direction: -1 | 1): void {
  const exists = (noteId: string): boolean => findNoteById(useTreeStore.getState().index, noteId) !== null;
  if (!useWorkspaceStore.getState().step(direction, exists)) return;
  const noteId = useWorkspaceStore.getState().openNoteId;
  const note = noteId === null ? null : findNoteById(useTreeStore.getState().index, noteId);
  if (note !== null) revealNote(note);
}

/** 링크를 따라간 뒤 돌아온다(설계서 9.3절). Alt+←·Alt+→, 마우스 옆 단추. */
export function useNoteNavigation(): void {
  useEffect(() => {
    const text = shellText();
    const stops = [
      registerCommand({ id: "nav.back", title: text.goBack, shortcut: "Alt+←", run: () => navigate(-1) }),
      registerCommand({ id: "nav.forward", title: text.goForward, shortcut: "Alt+→", run: () => navigate(1) }),
    ];
    // 마우스 옆 단추(뒤로 3, 앞으로 4)
    const onMouseUp = (event: MouseEvent): void => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      navigate(event.button === 3 ? -1 : 1);
    };
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      for (const stop of stops) stop();
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);
}
