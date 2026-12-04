import { ChevronDown, ChevronRight, Copy, SquareTerminal } from "lucide-react";
import { useEffect, useState } from "react";
import type { ClaudeCodeInfo } from "@shared/ipc/contract.js";
import { reportError, reportNotice } from "./notice-store.js";

/** Claude Code 설치 안내 */
const SETUP_URL = "https://code.claude.com/docs/en/setup";

const STATUS_TEXT = {
  connected: "연결됨",
  disconnected: "연결 안 됨",
  missing: "설치되지 않음",
} as const;

const STATUS_DESCRIPTION = {
  connected:
    "Claude Code에서 DevNote 노트를 찾고, 읽고, 고치고, 내보낼 수 있습니다.",
  disconnected:
    "연결하면 Claude Code에서 DevNote 노트를 찾고, 읽고, 고치고, 내보낼 수 있습니다.",
  missing: "Claude Code를 설치한 뒤 여기서 연결합니다.",
} as const;

function CommandLine({
  label,
  command,
}: {
  readonly label: string;
  readonly command: string;
}) {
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
      <button
        type="button"
        className="settings-icon-button"
        aria-label={`${label} 명령 복사`}
        title="복사"
        onClick={copy}
      >
        <Copy size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 설정 "Claude Code": 연결 상태와 [연결]·[해제], 직접 할 사람을 위한 명령(설계서 11.7절) */
export function ClaudeCodeSection() {
  const [info, setInfo] = useState<ClaudeCodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    let open = true;
    void window.devnote.claudeCode.info().then(
      (next) => open && setInfo(next),
      (cause: unknown) =>
        reportError("Claude Code 연결 상태를 확인하지 못했습니다", cause),
    );
    return () => {
      open = false;
    };
  }, []);

  const change = async (connect: boolean): Promise<void> => {
    setBusy(true);
    try {
      setInfo(
        await (connect
          ? window.devnote.claudeCode.connect()
          : window.devnote.claudeCode.disconnect()),
      );
      reportNotice({
        level: "info",
        text: connect
          ? "Claude Code에 연결했습니다. 새로 여는 Claude Code 세션부터 DevNote를 씁니다."
          : "Claude Code 연결을 해제했습니다. 노트는 그대로입니다.",
      });
    } catch (cause) {
      reportError(
        connect
          ? "Claude Code에 연결하지 못했습니다"
          : "연결을 해제하지 못했습니다",
        cause,
      );
    } finally {
      setBusy(false);
    }
  };

  const status = info?.status ?? null;
  return (
    <>
      <p className="settings-intro">
        Claude Code에서 DevNote 노트를 찾고, 읽고, 고치고, 내보낼 수 있습니다.
      </p>
      <div className="settings-item">
        <div className="settings-connector">
          <span className="settings-connector-icon" aria-hidden>
            <SquareTerminal size={17} />
          </span>
          <div className="settings-item-text">
            <div className="settings-item-name">Claude Code</div>
            <div className="settings-item-description">
              <span
                className={
                  status === "connected"
                    ? "settings-status connected"
                    : "settings-status"
                }
              >
                {status === null ? "확인하는 중…" : STATUS_TEXT[status]}
              </span>
            </div>
          </div>
        </div>
        <div className="settings-item-control">
          {status === "missing" && (
            <button
              type="button"
              className="settings-button"
              onClick={() => void window.devnote.app.openExternal(SETUP_URL)}
            >
              설치 안내
            </button>
          )}
          {status === "connected" && (
            <button
              type="button"
              className="settings-button"
              disabled={busy}
              onClick={() => void change(false)}
            >
              {busy ? "해제하는 중…" : "해제"}
            </button>
          )}
          {status === "disconnected" && (
            <button
              type="button"
              className="settings-button primary"
              disabled={busy}
              onClick={() => void change(true)}
            >
              {busy ? "연결하는 중…" : "연결"}
            </button>
          )}
        </div>
      </div>
      <p className="settings-note">
        연결을 해제해도 노트는 그대로입니다. 연결하거나 해제하면 새로 여는
        Claude Code 세션부터 적용됩니다.
      </p>
      {info !== null && (
        <>
          <button
            type="button"
            className="settings-disclosure"
            aria-expanded={manualOpen}
            onClick={() => setManualOpen((open) => !open)}
          >
            {manualOpen ? (
              <ChevronDown size={13} aria-hidden />
            ) : (
              <ChevronRight size={13} aria-hidden />
            )}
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
