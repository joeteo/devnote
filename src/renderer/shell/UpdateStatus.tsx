import type { UpdateState } from "@shared/app-update.js";
import { shellText } from "./messages/index.js";
import { useUpdateStore } from "./update-store.js";

/** 업데이트 상태 한 줄과 단추. 설정 "정보" 와 첫 화면("더 새 Vault")이 함께 쓴다 */
export function updateText(state: UpdateState, automatic: boolean): string {
  const text = shellText();
  switch (state.kind) {
    case "unsupported":
      return text.updateUnsupported;
    case "idle":
      return automatic ? text.updateIdleAutomatic : text.updateIdleManual;
    case "checking":
      return text.checking;
    case "latest":
      return text.upToDate;
    case "downloading":
      return text.downloadingUpdate(state.version, state.percent);
    case "ready":
      if (state.installer !== null) return text.updateReadyInstaller(state.version);
      if (state.deferred) return text.updateReadyDeferred(state.version);
      return state.needsPassword ? text.updateReadyPassword(state.version) : text.updateReadyRestart(state.version);
    case "available":
      return text.updateDownloadFailed(state.version);
    case "handoff":
      return text.updateHandoff;
    case "error":
      return text.updateError(state.message);
  }
}

export function UpdateControl({ state }: { readonly state: UpdateState }) {
  const text = shellText();
  const { check, install } = useUpdateStore.getState();
  if (state.kind === "ready") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        {state.needsPassword || state.installer !== null ? text.install : text.restart}
      </button>
    );
  }
  if (state.kind === "available") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        {text.download}
      </button>
    );
  }
  if (state.kind === "handoff") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        {text.quitDevNote}
      </button>
    );
  }
  const busy = state.kind === "checking" || state.kind === "downloading";
  return (
    <button type="button" className="settings-button" disabled={busy || state.kind === "unsupported"} onClick={() => void check()}>
      {text.checkForUpdates}
    </button>
  );
}
