import { ChevronDown, ChevronRight, Copy, SquareTerminal } from "lucide-react";
import { useEffect, useState } from "react";
import type { ClaudeCodeInfo } from "@shared/ipc/contract.js";
import { askChoice } from "./confirm-store.js";
import { reportError, reportNotice } from "./notice-store.js";
import { SettingsRow } from "./SettingsRow.js";

/** Claude Code 설치 안내 */
const SETUP_URL = "https://code.claude.com/docs/en/setup";

const STATUS_TEXT = { connected: "연결됨", disconnected: "연결 안 됨", missing: "설치되지 않음" } as const;

function CommandLine({ label, command }: { readonly label: string; readonly command: string }) {
  const copy = (): void => {
    void navigator.clipboard.writeText(command).then(
      () => reportNotice({ level: "info", text: "명령을 복사했습니다." }),
      (cause: unknown) => reportError("복사하지 못했습니다", cause),
    );
  };
  return (
    <div className="settings-command">
      <span className="settings-command-label">{label}</span>
      <code title={command}>{command}</code>
      <button type="button" className="settings-icon-button" aria-label={`${label} 명령 복사`} title="복사" onClick={copy}>
        <Copy size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 설정 "MCP": 연결 대상마다 상태와 [연결]·[해제], 직접 할 사람을 위한 명령(설계서 11.7절). 지금은 Claude Code 하나 */
export function McpSection() {
  const [info, setInfo] = useState<ClaudeCodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    let open = true;
    void window.devnote.claudeCode.info().then(
      (next) => open && setInfo(next),
      (cause: unknown) => reportError("Claude Code 연결 상태를 확인하지 못했습니다", cause),
    );
    return () => {
      open = false;
    };
  }, []);

  const change = async (connect: boolean): Promise<void> => {
    // 연결은 Claude Code 의 권한 설정도 바꿀 수 있어 먼저 묻는다. 연결한 뒤에는 아래 스위치로 바꾼다
    let autoApprove = false;
    if (connect) {
      // 기본(Enter)은 Claude Code 의 원래 동작대로 매번 묻기. 원하는 사람만 묻지 않기를 고른다
      const choice = await askChoice({
        title: "Claude Code가 DevNote 도구를 쓸 때 허락을 묻지 않게 할까요?",
        body: "나중에 이 화면에서 바꿀 수 있습니다.",
        confirmLabel: "매번 묻기",
        alternativeLabel: "묻지 않기",
      });
      if (choice === "cancel") return;
      autoApprove = choice === "alternative";
    }
    setBusy(true);
    try {
      setInfo(await (connect ? window.devnote.claudeCode.connect(autoApprove) : window.devnote.claudeCode.disconnect()));
      reportNotice({
        level: "info",
        text: connect ? "Claude Code에 연결했습니다. 새로 여는 Claude Code 세션부터 DevNote를 씁니다." : "Claude Code 연결을 해제했습니다. 노트는 그대로입니다.",
      });
    } catch (cause) {
      reportError(connect ? "Claude Code에 연결하지 못했습니다" : "연결을 해제하지 못했습니다", cause);
    } finally {
      setBusy(false);
    }
  };

  const changeAutoApprove = async (allowed: boolean): Promise<void> => {
    try {
      setInfo(await window.devnote.claudeCode.setAutoApprove(allowed));
    } catch (cause) {
      reportError("Claude Code 설정을 바꾸지 못했습니다", cause);
    }
  };

  const status = info?.status ?? null;
  return (
    <>
      <p className="settings-intro">MCP로 연결한 AI 도구에서 DevNote 노트를 찾고, 읽고, 고치고, 내보낼 수 있습니다.</p>
      <div className="settings-item">
        <div className="settings-connector">
          <span className="settings-connector-icon" aria-hidden>
            <SquareTerminal size={17} />
          </span>
          <div className="settings-item-text">
            <div className="settings-item-name">Claude Code</div>
            <div className="settings-item-description">
              <span className={status === "connected" ? "settings-status connected" : "settings-status"}>{status === null ? "확인하는 중…" : STATUS_TEXT[status]}</span>
            </div>
          </div>
        </div>
        <div className="settings-item-control">
          {status === "missing" && (
            <button type="button" className="settings-button" onClick={() => void window.devnote.app.openExternal(SETUP_URL)}>
              설치 안내
            </button>
          )}
          {status === "connected" && (
            <button type="button" className="settings-button" disabled={busy} onClick={() => void change(false)}>
              {busy ? "해제하는 중…" : "해제"}
            </button>
          )}
          {status === "disconnected" && (
            <button type="button" className="settings-button primary" disabled={busy} onClick={() => void change(true)}>
              {busy ? "연결하는 중…" : "연결"}
            </button>
          )}
        </div>
      </div>
      {status === "connected" && info !== null && (
        <SettingsRow name="DevNote 도구를 쓸 때 묻지 않기" description="켜면 Claude Code가 DevNote 노트를 찾고 고칠 때마다 허락을 묻지 않습니다. 끄면 도구를 쓸 때마다 묻습니다.">
          <button
            type="button"
            role="switch"
            aria-checked={info.autoApprove}
            aria-label="DevNote 도구를 쓸 때 묻지 않기"
            className={info.autoApprove ? "settings-switch on" : "settings-switch"}
            onClick={() => void changeAutoApprove(!info.autoApprove)}
          >
            <span className="settings-switch-knob" />
          </button>
        </SettingsRow>
      )}
      <p className="settings-note">연결을 해제해도 노트는 그대로입니다. 연결하거나 해제하면 새로 여는 세션부터 적용됩니다.</p>
      {info !== null && (
        <>
          <button type="button" className="settings-disclosure" aria-expanded={manualOpen} onClick={() => setManualOpen((open) => !open)}>
            {manualOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
            터미널에서 직접 하기
          </button>
          {manualOpen && (
            <div className="settings-commands">
              <CommandLine label="연결" command={info.commands.add} />
              <CommandLine label="확인" command={info.commands.check} />
              <CommandLine label="해제" command={info.commands.remove} />
            </div>
          )}
        </>
      )}
    </>
  );
}