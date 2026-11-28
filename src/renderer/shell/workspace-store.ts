import { create } from "zustand";

interface WorkspaceState {
  /** 편집기에 열린 노트. 이동해도 바뀌지 않도록 ID 로 가리킨다. */
  readonly openNoteId: string | null;
  open(noteId: string): void;
  close(): void;
}

export const useWorkspaceStore = create<WorkspaceState>()((set) => ({
  openNoteId: null,
  open: (noteId) => set({ openNoteId: noteId }),
  close: () => set({ openNoteId: null }),
}));
