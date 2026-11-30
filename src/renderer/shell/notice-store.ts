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
  /** 마우스를 올린 동안은 사라지지 않는다. 내리면 시간을 처음부터 다시 잰다 */
  hold(held: boolean): void;
}

/** 안내는 잠시, 경고는 조금 더 보이고 사라진다. 오류는 닫을 때까지 남는다. */
const VISIBLE_MS: Readonly<Record<NoticeLevel, number | null>> = { info: 6000, warn: 10000, error: null };
/** 단추가 달린 알림은 누를 틈을 더 준다 */
const ACTION_EXTRA_MS = 4000;

let timer: number | undefined;

function visibleMs(notice: Notice): number | null {
  const base = VISIBLE_MS[notice.level];
  return base === null ? null : base + (notice.action === undefined ? 0 : ACTION_EXTRA_MS);
}

/** 상태바 알림. 어느 패널이든 여기로 보고한다. */
export const useNoticeStore = create<NoticeState>()((set, get) => {
  const schedule = (notice: Notice): void => {
    window.clearTimeout(timer);
    const ms = visibleMs(notice);
    if (ms !== null) timer = window.setTimeout(() => get().clear(notice), ms);
  };
  return {
    notice: null,
    report: (notice) => {
      set({ notice });
      schedule(notice);
    },
    clear: (notice) => {
      if (get().notice !== notice) return;
      window.clearTimeout(timer);
      set({ notice: null });
    },
    hold: (held) => {
      const notice = get().notice;
      if (notice === null) return;
      if (held) window.clearTimeout(timer);
      else schedule(notice);
    },
  };
});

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
