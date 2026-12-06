import { useEffect, useState } from "react";
import type { StartupState } from "@shared/ipc/contract.js";
import appIcon from "../../../resources/icon.svg";
import { SelectMenu } from "../ui/SelectMenu.js";
import { LANGUAGE_OPTIONS, changeLanguage } from "./language.js";
import { shellText } from "./messages/index.js";
import { errorMessageOf } from "./notice-store.js";
import { TopBar } from "./TopBar.js";
import { UpdateControl, updateText } from "./UpdateStatus.js";
import { useUpdateStore, watchUpdates } from "./update-store.js";
import "./shell.css";

/** 이보다 긴 Vault 경로는 깊은 폴더에서 Windows 경로 길이 제한(260자)에 걸릴 수 있다(설계서 8.1절) */
const LONG_PATH = 80;

type Choosing = Extract<StartupState, { kind: "choose" }>;

/**
 * Vault 를 고르기 전의 첫 화면(설계서 13절). 처음 실행했거나 지난번 Vault 를 찾지 못했을 때 보인다.
 * 고르면 main 이 그 Vault 를 열고 창을 새로 읽어 앱 화면으로 바뀐다.
 */
export function WelcomeScreen({ state }: { readonly state: Choosing }) {
  const text = shellText();
  const [target, setTarget] = useState(state.suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateStore((store) => store.state);
  useEffect(() => watchUpdates(), []);

  const open = async (folder: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await window.devnote.app.switchVault(folder);
    } catch (cause) {
      setError(text.openVaultFailed(errorMessageOf(cause)));
      setBusy(false);
    }
  };

  const changeLocation = async (): Promise<void> => {
    const picked = await window.devnote.app.pickFolder(target.path);
    if (picked !== null) setTarget(picked);
  };

  const openExisting = async (): Promise<void> => {
    const folder = await window.devnote.app.pickVaultFolder();
    if (folder !== null) await open(folder);
  };

  const retryMissing = async (): Promise<void> => {
    const next = await window.devnote.app.startup();
    if (next.kind === "ready") window.location.reload();
    else if (state.problem !== null) setError(text.stillMissing);
  };

  return (
    <>
      {/* 뒤에 빈 앱 화면을 깔고 그 위에 창을 띄운다. Vault 없이는 할 일이 없어 창은 닫히지 않는다 */}
      <div className="shell" aria-hidden>
        <TopBar vaultName="" />
        <div className="shell-body">
          <div className="left-panel" />
          <main className="shell-center" />
          <aside className="side-panel" />
        </div>
      </div>
      <div className="settings-backdrop">
        <div className="welcome-dialog" role="dialog" aria-label={text.chooseVault}>
          <div className="welcome-head">
            <img src={appIcon} alt="" width={40} height={40} />
            <div>
              <h1>DevNote</h1>
              <p>{text.welcomeLead}</p>
            </div>
            <SelectMenu
              triggerClassName="settings-select welcome-language"
              label={text.language}
              value={window.devnote.app.locale}
              options={LANGUAGE_OPTIONS}
              onChange={(locale) => void changeLanguage(locale)}
            />
          </div>

          {state.problem?.kind === "missing" && (
            <div className="welcome-missing" role="alert">
              <div>
                <strong>{text.missingVault}</strong>
                <div className="welcome-path">{state.problem.path}</div>
                <div className="welcome-missing-reason">{text.missingVaultReason}</div>
              </div>
              <button type="button" className="settings-button" onClick={() => void retryMissing()}>
                {text.findAgain}
              </button>
            </div>
          )}
          {state.problem?.kind === "too-new" && (
            <div className="welcome-missing" role="alert">
              <div>
                <strong>{text.tooNewVault}</strong>
                <div className="welcome-path">{state.problem.path}</div>
                <div className="welcome-missing-reason">
                  {update.kind === "idle" ? text.updateToOpen : updateText(update, true)}
                </div>
              </div>
              <UpdateControl state={update} />
            </div>
          )}

          <section className="welcome-option">
            <div className="settings-item-name">{text.createVault}</div>
            <div className="settings-item-description">{text.createVaultDescription}</div>
            <div className="welcome-location">
              <span className="welcome-path" title={target.path}>
                {target.path}
              </span>
              <button type="button" className="settings-button" disabled={busy} onClick={() => void changeLocation()}>
                {text.changeLocation}
              </button>
            </div>
            {target.isVault && <p className="welcome-hint">{text.alreadyVault}</p>}
            {target.path.length > LONG_PATH && (
              <p className="welcome-warning">{text.longPathWarning}</p>
            )}
            <div className="welcome-actions">
              <button type="button" className="settings-button primary" disabled={busy} onClick={() => void open(target.path)}>
                {target.isVault ? text.openThisVault : text.create}
              </button>
            </div>
          </section>

          <section className="welcome-option row">
            <div>
              <div className="settings-item-name">{text.openExistingVault}</div>
              <div className="settings-item-description">{text.openExistingVaultDescription}</div>
            </div>
            <button type="button" className="settings-button" disabled={busy} onClick={() => void openExisting()}>
              {text.chooseFolder}
            </button>
          </section>

          {error !== null && (
            <p className="welcome-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
