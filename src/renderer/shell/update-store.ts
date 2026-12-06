import { create } from "zustand";
import type { UpdateState } from "@shared/app-update.js";
import { withObjectParticle } from "@shared/i18n/korean.js";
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
        text:
          state.installer !== null
            ? `DevNote ${withObjectParticle(state.version)} 받았습니다. [설치]를 누르면 설치 창을 엽니다.`
            : state.needsPassword
              ? `DevNote ${withObjectParticle(state.version)} 받았습니다. 설치할 때 시스템 관리자 비밀번호를 묻습니다.`
              : `DevNote ${withObjectParticle(state.version)} 받았습니다. 다시 시작하면 적용됩니다.`,
        action: { label: state.needsPassword || state.installer !== null ? "설치" : "다시 시작", run: () => void useUpdateStore.getState().install() },
      });
    }
    // macOS 에서 새 판을 받지 못했다: 다시 받거나 릴리스 페이지에서 받는다
    if (state.kind === "available" && previous.kind !== "available") {
      reportNotice({
        level: "warn",
        text: `DevNote 새 버전 ${state.version}을 받지 못했습니다.`,
        action: { label: "다시 받기", run: () => void useUpdateStore.getState().install() },
      });
    }
    if (state.kind === "handoff" && previous.kind !== "handoff") {
      reportNotice({
        level: "info",
        text: "열린 창에서 DevNote를 응용 프로그램 폴더로 끌어다 놓고 '대치'를 누르세요.",
        action: { label: "DevNote 끝내기", run: () => void useUpdateStore.getState().install() },
      });
    }
  };
  void window.devnote.update.state().then(apply);
  return window.devnote.update.onChanged(apply);
}
