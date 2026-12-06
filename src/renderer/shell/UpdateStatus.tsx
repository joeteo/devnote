import type { UpdateState } from "@shared/app-update.js";
import { withObjectParticle } from "@shared/i18n/korean.js";
import { useUpdateStore } from "./update-store.js";

/** 업데이트 상태 한 줄과 단추. 설정 "정보" 와 첫 화면("더 새 Vault")이 함께 쓴다 */
export function updateText(state: UpdateState, automatic: boolean): string {
  switch (state.kind) {
    case "unsupported":
      return "개발 실행에서는 업데이트를 확인하지 않습니다.";
    case "idle":
      return automatic ? "새 버전이 나오면 알아서 받아 둡니다." : "[업데이트 확인]을 누르면 새 버전을 확인합니다.";
    case "checking":
      return "확인하는 중…";
    case "latest":
      return "최신 버전입니다.";
    case "downloading":
      return `${state.version} 받는 중… ${state.percent}%`;
    case "ready":
      if (state.installer !== null) return `${withObjectParticle(state.version)} 받았습니다. [설치]를 누르면 설치 창을 엽니다.`;
      return state.needsPassword
        ? `${withObjectParticle(state.version)} 받았습니다. [설치]를 누르면 시스템 관리자 비밀번호를 묻고 설치합니다.`
        : `${withObjectParticle(state.version)} 받았습니다. 다시 시작하면 적용됩니다.`;
    case "available":
      return `새 버전 ${state.version}이 나왔지만 받지 못했습니다. [받기]로 다시 받거나 릴리스 페이지에서 받아 주세요.`;
    case "handoff":
      return "열린 창에서 DevNote를 응용 프로그램 폴더로 끌어다 놓고 '대치'를 누르세요. 그 전에 DevNote를 끝냅니다.";
    case "error":
      return `확인하지 못했습니다: ${state.message}`;
  }
}

export function UpdateControl({ state }: { readonly state: UpdateState }) {
  const { check, install } = useUpdateStore.getState();
  if (state.kind === "ready") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        {state.needsPassword || state.installer !== null ? "설치" : "다시 시작"}
      </button>
    );
  }
  if (state.kind === "available") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        받기
      </button>
    );
  }
  if (state.kind === "handoff") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        DevNote 끝내기
      </button>
    );
  }
  const busy = state.kind === "checking" || state.kind === "downloading";
  return (
    <button type="button" className="settings-button" disabled={busy || state.kind === "unsupported"} onClick={() => void check()}>
      업데이트 확인
    </button>
  );
}
