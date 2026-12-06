import { create } from "zustand";
import type { UpdateState } from "@shared/app-update.js";
import { withObjectParticle } from "./korean.js";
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
      reportError("업데이트를 확인하지 못했습니다", cause);
    }
  },
  async install() {
    try {
      await window.devnote.update.install();
    } catch (cause) {
      reportError("업데이트를 적용하지 못했습니다", cause);
    }
  },
}));

/** 앱을 띄울 때 한 번. 새 판을 다 받으면 상태바에 한 번 알린다 — 그냥 두어도 다음에 끌 때 설치된다 */
export function watchUpdates(): () => void {
  const apply = (state: UpdateState): void => {
    const previous = useUpdateStore.getState().state;
    useUpdateStore.setState({ state });
    if (state.kind === "ready" && previous.kind !== "ready") {
      reportNotice({
        level: "info",
        text: state.needsPassword
          ? `DevNote ${withObjectParticle(state.version)} 받았습니다. 설치할 때 시스템 관리자 비밀번호를 묻습니다.`
          : `DevNote ${withObjectParticle(state.version)} 받았습니다. 다시 시작하면 적용됩니다.`,
        action: { label: state.needsPassword ? "설치" : "다시 시작", run: () => void useUpdateStore.getState().install() },
      });
    }
    // 자동으로 설치할 수 없는 OS(서명 없는 macOS)는 받을 곳을 알린다
    if (state.kind === "available" && previous.kind !== "available") {
      reportNotice({
        level: "info",
        text: `DevNote 새 버전 ${state.version}이 나왔습니다.`,
        action: { label: "내려받기", run: () => void window.devnote.app.openExternal(state.url) },
      });
    }
  };
  void window.devnote.update.state().then(apply);
  return window.devnote.update.onChanged(apply);
}
