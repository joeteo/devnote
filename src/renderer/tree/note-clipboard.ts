import { create } from "zustand";
import type { TreeNoteNode } from "@shared/ipc/contract.js";

/** 트리에서 복사한 노트. 앱 안에서만 기억한다(시스템 클립보드는 편집기 글자에 쓴다). */
interface NoteClipboardState {
  readonly notes: readonly TreeNoteNode[];
  copy(notes: readonly TreeNoteNode[]): void;
}

export const useNoteClipboard = create<NoteClipboardState>()((set) => ({
  notes: [],
  copy: (notes) => set({ notes }),
}));
