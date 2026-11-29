import { create } from "zustand";

export type NoticeLevel = "info" | "warn" | "error";

export interface Notice {
  readonly level: NoticeLevel;
  readonly text: string;
  /** 알림 옆 단추 하나. 예: 내보낸 파일의 "폴더 열기" */
  readonly action?: { readonly label: string; readonly run: () => void };
}

interface NoticeState {
  readonly notice: Notice | null;
  report(notice: Notice): void;
  clear(notice: Notice): void;
}

/** 안내는 잠시 보이고 사라진다. 경고와 오류는 다음 알림이 올 때까지 남는다. */
const INFO_VISIBLE_MS = 4000;
/** 단추가 달린 안내는 누를 틈을 더 준다 */
const ACTION_VISIBLE_MS = 10000;

/** 상태바 알림. 어느 패널이든 여기로 보고한다. */
export const useNoticeStore = create<NoticeState>()((set, get) => ({
  notice: null,
  report: (notice) => {
    set({ notice });
    if (notice.level === "info") window.setTimeout(() => get().clear(notice), notice.action === undefined ? INFO_VISIBLE_MS : ACTION_VISIBLE_MS);
  },
  clear: (notice) => {
    if (get().notice === notice) set({ notice: null });
  },
}));

export function reportNotice(notice: Notice): void {
  useNoticeStore.getState().report(notice);
}

/** IPC 를 거친 오류에 붙는 Electron 머리말. 사용자에게는 원래 메시지만 보인다. */
const IPC_ERROR_PREFIX = /^Error invoking remote method '[^']+': (?:\w*Error: )?/;

export function errorMessageOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  return message.replace(IPC_ERROR_PREFIX, "");
}

export function reportError(prefix: string, cause: unknown): void {
  reportNotice({ level: "error", text: `${prefix}: ${errorMessageOf(cause)}` });
}
