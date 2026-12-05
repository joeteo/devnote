import { useCallback, useEffect, useState } from "react";
import type { AboutInfo, UpdateState } from "@shared/app-update.js";
import { ISSUES_URL, feedbackFormUrl } from "@shared/app-links.js";
import appIcon from "../assets/app-icon.svg";
import { withObjectParticle } from "./korean.js";
import { LicensesView } from "./LicensesView.js";
import { SettingsRow } from "./SettingsRow.js";
import { useSettingsStore } from "./settings-store.js";
import { useUpdateStore } from "./update-store.js";

function updateText(state: UpdateState, automatic: boolean): string {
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
      return `${withObjectParticle(state.version)} 받았습니다. 다시 시작하면 적용됩니다.`;
    case "available":
      return `새 버전 ${state.version}이 나왔습니다. 내려받아 설치해 주세요.`;
    case "error":
      return `확인하지 못했습니다: ${state.message}`;
  }
}

function UpdateControl({ state }: { readonly state: UpdateState }) {
  const { check, install } = useUpdateStore.getState();
  if (state.kind === "ready") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void install()}>
        다시 시작
      </button>
    );
  }
  if (state.kind === "available") {
    return (
      <button type="button" className="settings-button primary" onClick={() => void window.devnote.app.openExternal(state.url)}>
        내려받기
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

/** 문제 신고 이슈. 버전·OS 를 미리 적어 둔다 */
function issueUrl(about: AboutInfo): string {
  const body = `\n\n---\nDevNote ${about.version} · ${about.platform}`;
  return `${ISSUES_URL}/new?body=${encodeURIComponent(body)}`;
}

/** 설정 "정보": 앱 이름·버전, 업데이트, 의견 보내기, 라이선스(설계서 13절) */
export function AboutSection() {
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const closeLicenses = useCallback(() => setLicensesOpen(false), []);
  const state = useUpdateStore((store) => store.state);
  const automatic = useSettingsStore((store) => store.app.autoUpdate);

  useEffect(() => {
    void window.devnote.app.about().then(setAbout);
  }, []);

  const open = (url: string): void => void window.devnote.app.openExternal(url);
  if (licensesOpen) return <LicensesView onBack={closeLicenses} />;

  return (
    <>
      <div className="about-head">
        <img className="about-icon" src={appIcon} alt="" width={56} height={56} />
        <div>
          <div className="about-name">DevNote</div>
          <div className="about-version">{about === null ? "" : `버전 ${about.version} · ${about.platform}`}</div>
        </div>
      </div>
      <SettingsRow name="업데이트" description={updateText(state, automatic)}>
        <UpdateControl state={state} />
      </SettingsRow>
      <SettingsRow name="자동으로 업데이트" description="새 버전을 알아서 받아 두고 다음에 시작할 때 적용합니다.">
        <button
          type="button"
          role="switch"
          aria-checked={automatic}
          aria-label="자동으로 업데이트"
          className={automatic ? "settings-switch on" : "settings-switch"}
          onClick={() => void useSettingsStore.getState().updateApp({ autoUpdate: !automatic })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
      <SettingsRow name="의견 보내기" description="버그나 바라는 점을 알려 주세요.">
        {about !== null && feedbackFormUrl !== null && (
          <button type="button" className="settings-button primary" onClick={() => open(feedbackFormUrl?.(about.version, about.platform) ?? "")}>
            의견 보내기
          </button>
        )}
        {about !== null && (
          <button type="button" className="settings-button" onClick={() => open(issueUrl(about))}>
            GitHub에서 신고
          </button>
        )}
      </SettingsRow>
      <SettingsRow name="라이선스" description="DevNote와 함께 쓴 오픈소스의 라이선스입니다.">
        <button type="button" className="settings-button" onClick={() => setLicensesOpen(true)}>
          라이선스 보기
        </button>
      </SettingsRow>
      <p className="about-copyright">© 2026 Jo SooHyun</p>
    </>
  );
}
