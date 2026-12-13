import { useState } from "react";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { NoteEditor } from "./NoteEditor.js";
import { editorText } from "./messages/index.js";

/** 본문 칸. 노트를 하나 또는 둘(좌우·상하) 열고, 서식 툴바는 위에 하나만 둔다(작업 중인 칸이 그린다) */
export function EditorPanes() {
  const panes = useWorkspaceStore((state) => state.panes);
  const split = useWorkspaceStore((state) => state.split);
  const openNoteId = useWorkspaceStore((state) => state.openNoteId);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null);

  if (panes.length === 0) {
    return (
      <div className="editor-empty">
        <p className="empty-state">{editorText().noNoteOpen}</p>
      </div>
    );
  }
  // 칸은 노트 ID 로 그린다. 한 칸을 닫아도 남은 칸의 편집기(되돌리기·스크롤)는 그대로 산다
  return (
    <div className="editor-area">
      <div className="editor-toolbar-slot" ref={setToolbarSlot} />
      <div className="editor-panes" data-split={split ?? undefined}>
        {panes.map((noteId) => (
          <NoteEditor key={noteId} noteId={noteId} active={noteId === openNoteId} split={split !== null} toolbarSlot={toolbarSlot} />
        ))}
      </div>
    </div>
  );
}
