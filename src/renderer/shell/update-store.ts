import { create } from "zustand";
import type { UpdateState } from "@shared/app-update.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";

interface UpdateStore {
  readonly state: UpdateState;
  check(): Promise<void>;
  install(): Promise<void>;
}

export const useUpdateStore = create<UpdateStore>()(() => ({
  state: { kind: "unsupported" },
  async check() {
    try {
      await window.devnote.update.check();
    } catch (cause) {
      reportError(shellText().couldNotCheckForUpdates, cause);
    }
  },
  async install() {
    try {
      await window.devnote.update.install();
    } catch (cause) {
      reportError(shellText().couldNotApplyUpdate, cause);
    }
  },
}));

/** 업데이트 상태만 따라간다(알림 없음). 설정 창처럼 노트 창 밖의 창이 쓴다. 알림은 노트 창의 watchUpdates 가 맡는다 */
export function followUpdateState(): () => void {
  const apply = (state: UpdateState): void => useUpdateStore.setState({ state });
  void window.devnote.update.state().then(apply);
  return window.devnote.update.onChanged(apply);
}

/**
 * 앱을 띄울 때 한 번. 새 판을 다 받으면 상태바에 한 번 알린다 — 그냥 두어도 다음에 끌 때 설치된다.
 * 지난번에 끌 때 AI 도구 때문에 설치를 미뤘으면 그 까닭을 알린다
 */
export function watchUpdates(): () => void {
  const apply = (state: UpdateState): void => {
    const text = shellText();
    const previous = useUpdateStore.getState().state;
    useUpdateStore.setState({ state });
    if (state.kind === "ready" && previous.kind !== "ready" && state.deferred) {
      reportNotice({ level: "info", text: text.updateDeferredNotice, action: { label: text.install, run: () => void useUpdateStore.getState().install() } });
    } else if (state.kind === "ready" && previous.kind !== "ready") {
      reportNotice({
        level: "info",
        text:
          state.installer !== null
            ? text.updateReadyInstallerNotice(state.version)
            : state.needsPassword
              ? text.updateReadyPasswordNotice(state.version)
              : text.updateReadyRestartNotice(state.version),
        action: { label: state.needsPassword || state.installer !== null ? text.install : text.restart, run: () => void useUpdateStore.getState().install() },
      });
    }
    // macOS 에서 새 판을 받지 못했다: 다시 받거나 릴리스 페이지에서 받는다
    if (state.kind === "available" && previous.kind !== "available") {
      reportNotice({
        level: "warn",
        text: text.updateDownloadFailedNotice(state.version),
        action: { label: text.downloadAgain, run: () => void useUpdateStore.getState().install() },
      });
    }
    if (state.kind === "handoff" && previous.kind !== "handoff") {
      reportNotice({
        level: "info",
        text: text.updateHandoffNotice,
        action: { label: text.quitDevNote, run: () => void useUpdateStore.getState().install() },
      });
    }
  };
  void window.devnote.update.state().then(apply);
  return window.devnote.update.onChanged(apply);
}
