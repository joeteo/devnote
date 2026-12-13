import { AppWindow, Copy, Plug, SquareTerminal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { AiTool } from "@shared/ai-tools.js";
import type { AiToolInfo } from "@shared/ipc/contract.js";
import { askChoice } from "./confirm-store.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";
import { SettingsRow } from "./SettingsRow.js";

/** 연결 상태 → 메시지 항목 */
const STATUS_MESSAGE = { connected: "statusConnected", disconnected: "statusDisconnected", missing: "statusMissing" } as const;

/** 연결 알림. 그 도구에서 DevNote 가 언제부터 보이는지 알린다 */
const CONNECTED_MESSAGE = { "claude-code": "connectedClaudeCode", "claude-desktop": "connectedClaudeDesktop", codex: "connectedCodex" } as const;

/** 글을 복사하고 상태바에 알린다 */
export function copyToClipboard(value: string, notice: string): void {
  void navigator.clipboard.writeText(value).then(
    () => reportNotice({ level: "info", text: notice }),
    (cause: unknown) => reportError(shellText().couldNotCopy, cause),
  );
}

/** 줄 하나의 뼈대: 왼쪽 아이콘·이름·설명, 오른쪽 [연결 설정 복사]와 단추 */
export function ConnectorRow(props: {
  readonly name: string;
  readonly icon: ReactNode;
  readonly description: ReactNode;
  readonly onCopy: () => void;
  readonly children: ReactNode;
}) {
  const text = shellText();
  return (
    <div className="settings-item" role="group" aria-label={props.name}>
      <div className="settings-connector">
        <span className="settings-connector-icon" aria-hidden>
          {props.icon}
        </span>
        <div className="settings-item-text">
          <div className="settings-item-name">{props.name}</div>
          <div className="settings-item-description">{props.description}</div>
        </div>
      </div>
      <div className="settings-item-control">
        <button type="button" className="settings-icon-button" aria-label={text.copyConnectionSettings} title={text.copyConnectionSettings} onClick={props.onCopy}>
          <Copy size={14} aria-hidden />
        </button>
        {props.children}
      </div>
    </div>
  );
}

/** [연결]로 등록하는 도구 한 줄. 줄마다 상태를 따로 확인해 먼저 끝난 줄부터 보인다(설계서 11.7절) */
export function AiToolRow({ tool }: { readonly tool: AiTool }) {
  const text = shellText();
  const [info, setInfo] = useState<AiToolInfo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let open = true;
    void window.devnote.aiTools.info(tool.id).then(
      (next) => open && setInfo(next),
      (cause: unknown) => reportError(shellText().couldNotCheckTool(tool.name), cause),
    );
    return () => {
      open = false;
    };
  }, [tool]);

  const change = async (connect: boolean): Promise<void> => {
    // Claude Code 연결은 권한 설정도 바꿀 수 있어 먼저 묻는다. 다른 도구는 그 도구의 허락 화면을 따른다
    let autoApprove = false;
    if (connect && tool.id === "claude-code") {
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
      setInfo(await (connect ? window.devnote.aiTools.connect(tool.id, autoApprove) : window.devnote.aiTools.disconnect(tool.id)));
      reportNotice({ level: "info", text: connect ? text[CONNECTED_MESSAGE[tool.id]] : text.disconnectedFrom(tool.name) });
    } catch (cause) {
      reportError(connect ? text.couldNotConnect(tool.name) : text.couldNotDisconnect, cause);
    } finally {
      setBusy(false);
    }
  };

  const changeAutoApprove = async (allowed: boolean): Promise<void> => {
    try {
      setInfo(await window.devnote.aiTools.setAutoApprove(tool.id, allowed));
    } catch (cause) {
      reportError(text.couldNotChangeClaudeCodeSetting, cause);
    }
  };

  const copy = (): void => {
    if (info === null) return;
    const { target } = info.copy;
    copyToClipboard(info.copy.text, target.kind === "terminal" ? text.copiedForTerminal : text.copiedForFile(target.path));
  };

  const status = info?.status ?? null;
  return (
    <>
      <ConnectorRow
        name={tool.name}
        icon={tool.kind === "terminal" ? <SquareTerminal size={17} /> : <AppWindow size={17} />}
        description={<span className={status === "connected" ? "settings-status connected" : "settings-status"}>{status === null ? text.checking : text[STATUS_MESSAGE[status]]}</span>}
        onCopy={copy}
      >
        {status === "missing" && (
          <button type="button" className="settings-button" onClick={() => void window.devnote.app.openExternal(tool.setupUrl)}>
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
      </ConnectorRow>
      {tool.id === "claude-code" && status === "connected" && info !== null && (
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
    </>
  );
}

/** 목록에 없는 도구: 연결 설정(mcpServers JSON)을 복사하고, 넣는 법은 사이트 안내로 */
export function OtherAiToolsRow({ guideUrl }: { readonly guideUrl: string }) {
  const text = shellText();
  const copy = (): void => {
    void window.devnote.aiTools.genericConfig().then(
      (config) => copyToClipboard(config, shellText().copiedForOtherTool),
      (cause: unknown) => reportError(shellText().couldNotCopy, cause),
    );
  };
  return (
    <ConnectorRow name={text.otherAiTools} icon={<Plug size={17} />} description={text.otherAiToolsDescription} onCopy={copy}>
      <button type="button" className="settings-button" onClick={() => void window.devnote.app.openExternal(guideUrl)}>
        {text.viewGuide}
      </button>
    </ConnectorRow>
  );
}
