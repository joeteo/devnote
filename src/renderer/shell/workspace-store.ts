import { create } from "zustand";

/** 뒤로·앞으로 기록의 최대 길이 */
const HISTORY_LIMIT = 100;

export interface NoteReveal {
  readonly needles: readonly string[];
  /** 찾아갈 줄. 없으면 첫 결과 */
  readonly line: string | null;
  /** 같은 내용의 줄이 여럿일 때 그중 몇 번째인가(0부터) */
  readonly occurrence: number;
}

interface WorkspaceState {
  /** 편집기에 열린 노트. 이동해도 바뀌지 않도록 ID 로 가리킨다. */
  readonly openNoteId: string | null;
  /** 방금 만들어 아직 제목을 받지 않은 노트. 편집기 제목 칸이 비어 있고 커서가 거기 있다. */
  readonly untitledNoteId: string | null;
  /** 열었던 노트 ID 차례. Alt+←·Alt+→ 로 오간다 */
  readonly history: readonly string[];
  /** history 에서 지금 노트의 자리 */
  readonly historyIndex: number;
  /** 검색 결과로 연 노트에서 칠해 보일 낱말과 찾아갈 줄. 편집기가 받아 칠하고 그 자리로 옮긴 뒤 비운다 */
  readonly reveal: (NoteReveal & { readonly noteId: string; readonly request: number }) | null;
  /** 이미지·다이어그램 편집 화면이 노트 위에 열려 있다. 그동안 다른 노트로 바꾸지 않는다 */
  readonly overlayOpen: boolean;
  setOverlayOpen(open: boolean): void;
  /** 노트를 열고 그 안에서 낱말을 칠해 line 이 있는 곳으로 간다 */
  openAt(noteId: string, reveal: NoteReveal): void;
  takeReveal(noteId: string): NoteReveal | null;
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
  reveal: null,
  overlayOpen: false,
  setOverlayOpen: (open) => set({ overlayOpen: open }),
  open: (noteId) => set((state) => ({ openNoteId: noteId, untitledNoteId: null, ...pushed(state, noteId) })),
  openUntitled: (noteId) => set((state) => ({ openNoteId: noteId, untitledNoteId: noteId, ...pushed(state, noteId) })),
  openAt: (noteId, reveal) =>
    set((state) => ({
      openNoteId: noteId,
      untitledNoteId: null,
      reveal: { ...reveal, noteId, request: (state.reveal?.request ?? 0) + 1 },
      ...pushed(state, noteId),
    })),
  takeReveal(noteId) {
    const pending = get().reveal;
    if (pending === null || pending.noteId !== noteId) return null;
    set({ reveal: null });
    return { needles: pending.needles, line: pending.line, occurrence: pending.occurrence };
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
