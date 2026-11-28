import { create } from "zustand";

export type NoticeLevel = "info" | "warn" | "error";

export interface Notice {
  readonly level: NoticeLevel;
  readonly text: string;
}

interface NoticeState {
  readonly notice: Notice | null;
  report(notice: Notice): void;
}

/** 상태바 알림. 어느 패널이든 여기로 보고한다. */
export const useNoticeStore = create<NoticeState>()((set) => ({
  notice: null,
  report: (notice) => set({ notice }),
}));

export function reportNotice(notice: Notice): void {
  useNoticeStore.getState().report(notice);
}

export function reportError(prefix: string, cause: unknown): void {
  const detail = cause instanceof Error ? cause.message : String(cause);
  reportNotice({ level: "error", text: `${prefix}: ${detail}` });
}
