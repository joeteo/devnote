import { useEffect } from "react";
import { registerCommand } from "../shell/commands.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { findNoteById, keyOf } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { useExportStore } from "./export-store.js";

/** 내보내기를 명령 팔레트에 올린다. 범위는 지금 연 노트, 또는 트리에서 고른 항목 */
export function useExportCommands(): void {
  useEffect(() => {
    const openNote = () => {
      const noteId = useWorkspaceStore.getState().openNoteId;
      return noteId === null ? null : findNoteById(useTreeStore.getState().index, noteId);
    };
    const stops = [
      registerCommand({
        id: "export.note",
        title: "이 노트 내보내기",
        available: () => openNote() !== null,
        run: () => {
          const note = openNote();
          if (note !== null) useExportStore.getState().open([keyOf(note)]);
        },
      }),
      registerCommand({
        id: "export.selection",
        title: "트리에서 고른 항목 내보내기",
        available: () => useTreeStore.getState().selection.keys.size > 0,
        run: () => useExportStore.getState().open([...useTreeStore.getState().selection.keys]),
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
}
