import { revealAndOpenNote } from "../tree/tree-actions.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { useWorkspaceStore } from "./workspace-store.js";

/** AI 가 막 만든 노트는 트리가 다시 읽힐 때까지 없을 수 있다. 이만큼 기다린다 */
const WAIT_FOR_NOTE_MS = 15_000;

/**
 * "이 노트를 열어 달라"(MCP open_in_app, 설계서 11.5절)를 받아 연다. 시작할 때 받아 둔 것도 꺼낸다.
 * 트리에 그 노트가 보이고 편집 화면(이미지·다이어그램)이 닫혀 있을 때 연다. 해제 함수를 돌려준다
 */
export function followOpenNoteRequests(): () => void {
  let wanted: { readonly noteId: string; readonly until: number } | null = null;

  const tryOpen = (): void => {
    if (wanted === null) return;
    if (Date.now() > wanted.until) {
      wanted = null;
      return;
    }
    if (useWorkspaceStore.getState().overlayOpen) return;
    const tree = useTreeStore.getState();
    const note = tree.root === null ? null : findNoteById(tree.index, wanted.noteId);
    if (note === null) return;
    wanted = null;
    revealAndOpenNote(note);
  };

  const take = (): void => {
    void window.devnote.app.takeOpenNoteRequest().then((noteId) => {
      if (noteId === null) return;
      wanted = { noteId, until: Date.now() + WAIT_FOR_NOTE_MS };
      tryOpen();
    });
  };

  const stopTree = useTreeStore.subscribe(tryOpen);
  const stopWorkspace = useWorkspaceStore.subscribe((state, previous) => {
    if (state.overlayOpen !== previous.overlayOpen) tryOpen();
  });
  const stopRequests = window.devnote.app.onOpenNoteRequested(take);
  take();
  return () => {
    stopTree();
    stopWorkspace();
    stopRequests();
  };
}
