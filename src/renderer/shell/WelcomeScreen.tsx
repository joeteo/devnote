import { useState } from "react";
import type { StartupState } from "@shared/ipc/contract.js";
import appIcon from "../assets/app-icon.svg";
import { errorMessageOf } from "./notice-store.js";
import { TopBar } from "./TopBar.js";
import "./shell.css";

/** 이보다 긴 Vault 경로는 깊은 폴더에서 Windows 경로 길이 제한(260자)에 걸릴 수 있다(설계서 8.1절) */
const LONG_PATH = 80;

type Choosing = Extract<StartupState, { kind: "choose" }>;

/**
 * Vault 를 고르기 전의 첫 화면(설계서 13절). 처음 실행했거나 지난번 Vault 를 찾지 못했을 때 보인다.
 * 고르면 main 이 그 Vault 를 열고 창을 새로 읽어 앱 화면으로 바뀐다.
 */
export function WelcomeScreen({ state }: { readonly state: Choosing }) {
  const [target, setTarget] = useState({ path: state.suggested, isVault: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async (folder: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await window.devnote.app.switchVault(folder);
    } catch (cause) {
      setError(`Vault를 열지 못했습니다: ${errorMessageOf(cause)}`);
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
    else if (state.missing !== null) setError("아직 찾을 수 없습니다. 드라이브나 폴더가 연결돼 있는지 확인해 주세요.");
  };

  return (
    <div className="welcome">
      <TopBar vaultName="" />
      <main className="welcome-body">
        <div className="welcome-panel">
          <div className="welcome-head">
            <img src={appIcon} alt="" width={48} height={48} />
            <div>
              <h1>DevNote</h1>
              <p>노트를 저장할 폴더(Vault)를 정합니다.</p>
            </div>
          </div>

          {state.missing !== null && (
            <div className="welcome-missing" role="alert">
              <div>
                <strong>지난번에 연 Vault를 찾을 수 없습니다.</strong>
                <div className="welcome-path">{state.missing}</div>
              </div>
              <button type="button" className="settings-button" onClick={() => void retryMissing()}>
                다시 찾기
              </button>
            </div>
          )}

          <section className="welcome-option">
            <div className="settings-item-name">새 Vault 만들기</div>
            <div className="settings-item-description">노트와 이미지가 이 폴더에 저장됩니다.</div>
            <div className="welcome-location">
              <span className="welcome-path" title={target.path}>
                {target.path}
              </span>
              <button type="button" className="settings-button" disabled={busy} onClick={() => void changeLocation()}>
                위치 바꾸기…
              </button>
            </div>
            {target.path.length > LONG_PATH && (
              <p className="welcome-warning">경로가 깁니다. 폴더를 깊게 만들면 Windows 경로 길이 제한에 걸릴 수 있어 짧은 위치를 권합니다.</p>
            )}
            <div className="welcome-actions">
              <button type="button" className="settings-button primary" disabled={busy} onClick={() => void open(target.path)}>
                {target.isVault ? "이 Vault 열기" : "만들기"}
              </button>
            </div>
          </section>

          <section className="welcome-option row">
            <div>
              <div className="settings-item-name">기존 Vault 열기</div>
              <div className="settings-item-description">다른 PC에서 쓰던 Vault나 백업해 둔 폴더를 엽니다.</div>
            </div>
            <button type="button" className="settings-button" disabled={busy} onClick={() => void openExisting()}>
              폴더 고르기…
            </button>
          </section>

          {error !== null && (
            <p className="welcome-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
