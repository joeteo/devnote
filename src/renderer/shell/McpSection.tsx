import { ChevronDown, ChevronRight, Copy, SquareTerminal } from "lucide-react";
import { useEffect, useState } from "react";
import type { ClaudeCodeInfo } from "@shared/ipc/contract.js";
import { askChoice } from "./confirm-store.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";
import { SettingsRow } from "./SettingsRow.js";

/** Claude Code 설치 안내 */
const SETUP_URL = "https://code.claude.com/docs/en/setup";

/** 연결 상태 → 메시지 항목 */
const STATUS_MESSAGE = { connected: "statusConnected", disconnected: "statusDisconnected", missing: "statusMissing" } as const;

function CommandLine({ label, command }: { readonly label: string; readonly command: string }) {
  const text = shellText();
  const copy = (): void => {
    void navigator.clipboard.writeText(command).then(
      () => reportNotice({ level: "info", text: text.commandCopied }),
      (cause: unknown) => reportError(text.couldNotCopy, cause),
    );
  };
  return (
    <div className="settings-command">
      <span className="settings-command-label">{label}</span>
      <code title={command}>{command}</code>
      <button type="button" className="settings-icon-button" aria-label={text.copyCommand(label)} title={text.copy} onClick={copy}>
        <Copy size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 설정 "MCP": 연결 대상마다 상태와 [연결]·[해제], 직접 할 사람을 위한 명령(설계서 11.7절). 지금은 Claude Code 하나 */
export function McpSection() {
  const text = shellText();
  const [info, setInfo] = useState<ClaudeCodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    let open = true;
    void window.devnote.claudeCode.info().then(
      (next) => open && setInfo(next),
      (cause: unknown) => reportError(shellText().couldNotCheckClaudeCode, cause),
    );
    return () => {
      open = false;
    };
  }, []);

  const change = async (connect: boolean): Promise<void> => {
    // 연결은 Claude Code 의 권한 설정도 바꿀 수 있어 먼저 묻는다. 연결한 뒤에는 아래 스위치로 바꾼다
    let autoApprove = false;
    if (connect) {
      // 권하는 쪽은 묻지 않기(기본 단추). 매번 묻게 둘 사람은 옆 단추를 고른다
      const choice = await askChoice({
        title: text.autoApproveQuestion,
        body: text.autoApproveLater,
        confirmLabel: text.dontAskAgain,
        alternativeLabel: text.askEveryTime,
      });
      if (choice === "cancel") return;
      autoApprove = choice === "confirm";
    }
    setBusy(true);
    try {
      setInfo(await (connect ? window.devnote.claudeCode.connect(autoApprove) : window.devnote.claudeCode.disconnect()));
      reportNotice({
        level: "info",
        text: connect ? text.connectedToClaudeCode : text.disconnectedFromClaudeCode,
      });
    } catch (cause) {
      reportError(connect ? text.couldNotConnectClaudeCode : text.couldNotDisconnect, cause);
    } finally {
      setBusy(false);
    }
  };

  const changeAutoApprove = async (allowed: boolean): Promise<void> => {
    try {
      setInfo(await window.devnote.claudeCode.setAutoApprove(allowed));
    } catch (cause) {
      reportError(text.couldNotChangeClaudeCodeSetting, cause);
    }
  };

  const status = info?.status ?? null;
  return (
    <>
      <p className="settings-intro">{text.mcpIntro}</p>
      <div className="settings-item">
        <div className="settings-connector">
          <span className="settings-connector-icon" aria-hidden>
            <SquareTerminal size={17} />
          </span>
          <div className="settings-item-text">
            <div className="settings-item-name">Claude Code</div>
            <div className="settings-item-description">
              <span className={status === "connected" ? "settings-status connected" : "settings-status"}>{status === null ? text.checking : text[STATUS_MESSAGE[status]]}</span>
            </div>
          </div>
        </div>
        <div className="settings-item-control">
          {status === "missing" && (
            <button type="button" className="settings-button" onClick={() => void window.devnote.app.openExternal(SETUP_URL)}>
              {text.installationGuide}
            </button>
          )}
          {status === "connected" && (
            <button type="button" className="settings-button" disabled={busy} onClick={() => void change(false)}>
              {busy ? text.disconnecting : text.disconnect}
            </button>
          )}
          {status === "disconnected" && (
            <button type="button" className="settings-button primary" disabled={busy} onClick={() => void change(true)}>
              {busy ? text.connecting : text.connect}
            </button>
          )}
        </div>
      </div>
      {status === "connected" && info !== null && (
        <SettingsRow name={text.autoApprove} description={text.autoApproveDescription}>
          <button
            type="button"
            role="switch"
            aria-checked={info.autoApprove}
            aria-label={text.autoApprove}
            className={info.autoApprove ? "settings-switch on" : "settings-switch"}
            onClick={() => void changeAutoApprove(!info.autoApprove)}
          >
            <span className="settings-switch-knob" />
          </button>
        </SettingsRow>
      )}
      <p className="settings-note">{text.mcpNote}</p>
      {info !== null && (
        <>
          <button type="button" className="settings-disclosure" aria-expanded={manualOpen} onClick={() => setManualOpen((open) => !open)}>
            {manualOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
            {text.manualSetup}
          </button>
          {manualOpen && (
            <div className="settings-commands">
              <CommandLine label={text.connect} command={info.commands.add} />
              <CommandLine label={text.check} command={info.commands.check} />
              <CommandLine label={text.disconnect} command={info.commands.remove} />
            </div>
          )}
        </>
      )}
    </>
  );
}