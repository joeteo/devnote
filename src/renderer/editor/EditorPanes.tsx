import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { NoteEditor } from "./NoteEditor.js";
import { SplitButtons } from "./SplitButtons.js";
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
      <div className="editor-toolbar-row">
        <div className="editor-toolbar-slot" ref={setToolbarSlot} />
        <SplitButtons split={split} />
      </div>
      <div className="editor-panes" data-split={split ?? undefined}>
        {panes.map((noteId) =>
          noteId === null ? (
            <EmptyPane key="empty-pane" active={openNoteId === null} />
          ) : (
            <NoteEditor key={noteId} noteId={noteId} active={noteId === openNoteId} split={split !== null} toolbarSlot={toolbarSlot} />
          ),
        )}
      </div>
    </div>
  );
}

/** 분할 버튼으로 만든 빈 칸. 생기면 초점을 받고, 트리에서 고른 노트가 여기 열린다 */
function EmptyPane({ active }: { readonly active: boolean }) {
  const text = editorText();
  const paneRef = useRef<HTMLDivElement>(null);
  useEffect(() => paneRef.current?.focus(), []);
  return (
    <div
      ref={paneRef}
      className={active ? "editor-pane split empty-pane active" : "editor-pane split empty-pane"}
      tabIndex={-1}
      onMouseDownCapture={() => useWorkspaceStore.getState().activateEmptyPane()}
      onFocusCapture={() => useWorkspaceStore.getState().activateEmptyPane()}
    >
      <button
        type="button"
        className="pane-close"
        aria-label={text.closeEmptyPane}
        title={text.closeEmptyPane}
        onClick={() => useWorkspaceStore.getState().closeEmptyPane()}
      >
        <X size={15} aria-hidden />
      </button>
      <p className="empty-state">{text.emptyPane}</p>
    </div>
  );
}
