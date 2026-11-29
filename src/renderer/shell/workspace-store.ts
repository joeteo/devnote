import { create } from "zustand";

/** 뒤로·앞으로 기록의 최대 길이 */
const HISTORY_LIMIT = 100;

interface WorkspaceState {
  /** 편집기에 열린 노트. 이동해도 바뀌지 않도록 ID 로 가리킨다. */
  readonly openNoteId: string | null;
  /** 방금 만들어 아직 제목을 받지 않은 노트. 편집기 제목 칸이 비어 있고 커서가 거기 있다. */
  readonly untitledNoteId: string | null;
  /** 열었던 노트 ID 차례. Alt+←·Alt+→ 로 오간다 */
  readonly history: readonly string[];
  /** history 에서 지금 노트의 자리 */
  readonly historyIndex: number;
  /** 검색 결과로 연 노트에서 찾아 보일 말. 편집기가 받아 칠하고 그 자리로 옮긴 뒤 비운다 */
  readonly revealText: { readonly noteId: string; readonly text: string; readonly request: number } | null;
  /** 노트를 열고 그 안에서 text 가 있는 곳으로 간다 */
  openAt(noteId: string, text: string): void;
  takeRevealText(noteId: string): string | null;
  open(noteId: string): void;
  /** 새 노트를 열고 제목을 받는다. */
  openUntitled(noteId: string): void;
  /** 제목을 받았거나 그냥 떠났다. */
  titled(): void;
  close(): void;
  /** 뒤로(-1)·앞으로(1). exists 가 false 인 노트(지워진 것)는 건너뛴다. 옮겼으면 true */
  step(direction: -1 | 1, exists: (noteId: string) => boolean): boolean;
}

/** 새로 열면 앞으로 기록은 버리고 뒤에 붙인다. 지금 노트를 다시 열면 그대로 둔다. */
function pushed(state: WorkspaceState, noteId: string): Pick<WorkspaceState, "history" | "historyIndex"> {
  if (state.history[state.historyIndex] === noteId) return { history: state.history, historyIndex: state.historyIndex };
  const history = [...state.history.slice(0, state.historyIndex + 1), noteId].slice(-HISTORY_LIMIT);
  return { history, historyIndex: history.length - 1 };
}

export const useWorkspaceStore = create<WorkspaceState>()((set, get) => ({
  openNoteId: null,
  untitledNoteId: null,
  history: [],
  historyIndex: -1,
  revealText: null,
  open: (noteId) => set((state) => ({ openNoteId: noteId, untitledNoteId: null, ...pushed(state, noteId) })),
  openUntitled: (noteId) => set((state) => ({ openNoteId: noteId, untitledNoteId: noteId, ...pushed(state, noteId) })),
  openAt: (noteId, text) =>
    set((state) => ({
      openNoteId: noteId,
      untitledNoteId: null,
      revealText: { noteId, text, request: (state.revealText?.request ?? 0) + 1 },
      ...pushed(state, noteId),
    })),
  takeRevealText(noteId) {
    const pending = get().revealText;
    if (pending === null || pending.noteId !== noteId) return null;
    set({ revealText: null });
    return pending.text;
  },
  titled: () => set({ untitledNoteId: null }),
  close: () => set({ openNoteId: null, untitledNoteId: null }),
  step(direction, exists) {
    const { history, historyIndex } = get();
    for (let index = historyIndex + direction; index >= 0 && index < history.length; index += direction) {
      const noteId = history[index];
      if (noteId === undefined || !exists(noteId)) continue;
      set({ openNoteId: noteId, untitledNoteId: null, historyIndex: index });
      return true;
    }
    return false;
  },
}));
