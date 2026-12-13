import { create } from "zustand";

/** 버전 기록 창·휴지통 창 중 무엇이 열렸나(설계서 7절) */
interface HistoryDialogs {
  /** 버전 기록을 보는 노트 ID */
  readonly versionsOf: string | null;
  readonly trashOpen: boolean;
  /** 버전 비교에서 바뀐 곳 보기(끄면 그 항목 그대로). 앱을 켜 둔 동안 기억한다 */
  readonly showChanges: boolean;
  showVersions(noteId: string): void;
  showTrash(): void;
  close(): void;
  setShowChanges(value: boolean): void;
}

export const useHistoryDialogs = create<HistoryDialogs>()((set) => ({
  versionsOf: null,
  trashOpen: false,
  showChanges: true,
  showVersions: (noteId) => set({ versionsOf: noteId, trashOpen: false }),
  showTrash: () => set({ versionsOf: null, trashOpen: true }),
  close: () => set({ versionsOf: null, trashOpen: false }),
  setShowChanges: (value) => set({ showChanges: value }),
}));
