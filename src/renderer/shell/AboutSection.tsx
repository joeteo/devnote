import { useCallback, useEffect, useState } from "react";
import type { AboutInfo } from "@shared/app-update.js";
import { ISSUES_URL } from "@shared/app-links.js";
import appIcon from "../../../resources/icon.svg";
import { LicensesView } from "./LicensesView.js";
import { shellText } from "./messages/index.js";
import { SettingsRow } from "./SettingsRow.js";
import { useSettingsStore } from "./settings-store.js";
import { useUpdateStore } from "./update-store.js";
import { UpdateControl, updateText } from "./UpdateStatus.js";
import { showLatestWhatsNew } from "./whats-new-store.js";

/** 문제 신고 이슈. 버전·OS 를 미리 적어 둔다 */
function issueUrl(about: AboutInfo): string {
  const body = `\n\n---\nDevNote ${about.version} · ${about.platform}`;
  return `${ISSUES_URL}/new?body=${encodeURIComponent(body)}`;
}

/** 설정 "정보": 앱 이름·버전, 업데이트, 새 기능 안내, 의견 보내기, 라이선스(설계서 13절) */
export function AboutSection({ onClose }: { readonly onClose: () => void }) {
  const text = shellText();
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const closeLicenses = useCallback(() => setLicensesOpen(false), []);
  const state = useUpdateStore((store) => store.state);
  const automatic = useSettingsStore((store) => store.app.autoUpdate);
  const showWhatsNew = useSettingsStore((store) => store.app.showWhatsNew);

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
          <div className="about-version">{about === null ? "" : text.versionLine(about.version, about.platform)}</div>
        </div>
      </div>
      <SettingsRow name={text.updates} description={updateText(state, automatic)}>
        <UpdateControl state={state} />
      </SettingsRow>
      <SettingsRow name={text.autoUpdate} description={text.autoUpdateDescription}>
        <button
          type="button"
          role="switch"
          aria-checked={automatic}
          aria-label={text.autoUpdate}
          className={automatic ? "settings-switch on" : "settings-switch"}
          onClick={() => void useSettingsStore.getState().updateApp({ autoUpdate: !automatic })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
      <SettingsRow name={text.whatsNewSetting} description={text.whatsNewSettingDescription}>
        <button
          type="button"
          className="settings-button"
          onClick={() => {
            onClose();
            void showLatestWhatsNew();
          }}
        >
          {text.viewWhatsNew}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={showWhatsNew}
          aria-label={text.whatsNewSetting}
          className={showWhatsNew ? "settings-switch on" : "settings-switch"}
          onClick={() => void useSettingsStore.getState().updateApp({ showWhatsNew: !showWhatsNew })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
      <SettingsRow name={text.sendFeedback} description={text.sendFeedbackDescription}>
        {about !== null && (
          <button type="button" className="settings-button" onClick={() => open(issueUrl(about))}>
            {text.reportOnGitHub}
          </button>
        )}
      </SettingsRow>
      <SettingsRow name={text.licenses} description={text.licensesDescription}>
        <button type="button" className="settings-button" onClick={() => setLicensesOpen(true)}>
          {text.viewLicenses}
        </button>
      </SettingsRow>
      <p className="about-copyright">© 2026 Jo SooHyun</p>
    </>
  );
}
