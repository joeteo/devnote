import { AppWindow, Copy, Plug, SquareTerminal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { AiTool, AiToolId } from "@shared/ai-tools.js";
import type { AiToolInfo } from "@shared/ipc/contract.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";

/** 연결 상태 → 메시지 항목 */
const STATUS_MESSAGE = { connected: "statusConnected", disconnected: "statusDisconnected", missing: "statusMissing" } as const;

/** 연결 알림. 그 도구에서 DevNote 가 언제부터 보이는지 알린다 */
const CONNECTED_MESSAGE = { "claude-code": "connectedClaudeCode", "claude-desktop": "connectedClaudeDesktop", codex: "connectedCodex" } as const;

/** 상태 옆 안내. Codex 는 CLI 와 데스크톱 앱이 설정 파일 하나를 같이 쓴다 */
const TOOL_NOTE: Partial<Record<AiToolId, "codexCoversBoth">> = { codex: "codexCoversBoth" };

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
    setBusy(true);
    try {
      setInfo(await (connect ? window.devnote.aiTools.connect(tool.id) : window.devnote.aiTools.disconnect(tool.id)));
      reportNotice({ level: "info", text: connect ? text[CONNECTED_MESSAGE[tool.id]] : text.disconnectedFrom(tool.name) });
    } catch (cause) {
      reportError(connect ? text.couldNotConnect(tool.name) : text.couldNotDisconnect, cause);
    } finally {
      setBusy(false);
    }
  };

  const copy = (): void => {
    if (info === null) return;
    const { target } = info.copy;
    copyToClipboard(info.copy.text, target.kind === "terminal" ? text.copiedForTerminal : text.copiedForFile(target.path));
  };

  const status = info?.status ?? null;
  const note = TOOL_NOTE[tool.id];
  return (
    <ConnectorRow
        name={tool.name}
        icon={tool.kind === "terminal" ? <SquareTerminal size={17} /> : <AppWindow size={17} />}
        description={
          <>
            <span className={status === "connected" ? "settings-status connected" : "settings-status"}>{status === null ? text.checking : text[STATUS_MESSAGE[status]]}</span>
            {note !== undefined && <span className="settings-status-note">{text[note]}</span>}
          </>
        }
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
