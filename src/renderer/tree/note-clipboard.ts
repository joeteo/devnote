import { create } from "zustand";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { rebaseCategoryPath } from "@shared/vault-model/paths.js";

/** 트리에서 복사한 노트. 앱 안에서만 기억한다(시스템 클립보드는 편집기 글자에 쓴다). */
interface NoteClipboardState {
  readonly notes: readonly TreeNoteNode[];
  copy(notes: readonly TreeNoteNode[]): void;
  /** 폴더 이름이 바뀌면 복사해 둔 노트의 위치도 바꾼다 */
  rebase(from: string, to: string): void;
}

export const useNoteClipboard = create<NoteClipboardState>()((set) => ({
  notes: [],
  copy: (notes) => set({ notes }),
  rebase: (from, to) => set((state) => ({ notes: state.notes.map((note) => ({ ...note, categoryPath: rebaseCategoryPath(note.categoryPath, from, to) })) })),
}));
