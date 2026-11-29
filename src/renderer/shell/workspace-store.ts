import { create } from "zustand";

interface WorkspaceState {
  /** 편집기에 열린 노트. 이동해도 바뀌지 않도록 ID 로 가리킨다. */
  readonly openNoteId: string | null;
  /** 방금 만들어 아직 제목을 받지 않은 노트. 편집기 제목 칸이 비어 있고 커서가 거기 있다. */
  readonly untitledNoteId: string | null;
  open(noteId: string): void;
  /** 새 노트를 열고 제목을 받는다. */
  openUntitled(noteId: string): void;
  /** 제목을 받았거나 그냥 떠났다. */
  titled(): void;
  close(): void;
}

export const useWorkspaceStore = create<WorkspaceState>()((set) => ({
  openNoteId: null,
  untitledNoteId: null,
  open: (noteId) => set({ openNoteId: noteId, untitledNoteId: null }),
  openUntitled: (noteId) => set({ openNoteId: noteId, untitledNoteId: noteId }),
  titled: () => set({ untitledNoteId: null }),
  close: () => set({ openNoteId: null, untitledNoteId: null }),
}));
