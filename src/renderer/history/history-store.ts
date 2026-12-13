import { create } from "zustand";

/** 버전 기록 창·휴지통 창 중 무엇이 열렸나(설계서 7절) */
interface HistoryDialogs {
  /** 버전 기록을 보는 노트 ID */
  readonly versionsOf: string | null;
  readonly trashOpen: boolean;
  /** 버전 비교에서 바뀐 곳만 보기. 앱을 켜 둔 동안 기억한다 */
  readonly changesOnly: boolean;
  showVersions(noteId: string): void;
  showTrash(): void;
  close(): void;
  setChangesOnly(value: boolean): void;
}

export const useHistoryDialogs = create<HistoryDialogs>()((set) => ({
  versionsOf: null,
  trashOpen: false,
  changesOnly: true,
  showVersions: (noteId) => set({ versionsOf: noteId, trashOpen: false }),
  showTrash: () => set({ versionsOf: null, trashOpen: true }),
  close: () => set({ versionsOf: null, trashOpen: false }),
  setChangesOnly: (value) => set({ changesOnly: value }),
}));
