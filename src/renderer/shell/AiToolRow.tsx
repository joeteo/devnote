import { AppWindow, ChevronDown, ChevronRight, Copy, FolderOpen, Plug, SquareTerminal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { OTHER_AI_TOOLS, type AiTool, type AiToolId, type OtherAiToolId } from "@shared/ai-tools.js";
import type { AiToolInfo, AiToolManual, OtherAiToolGuide } from "@shared/ipc/contract.js";
import { SelectMenu } from "../ui/SelectMenu.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";

/** 연결 상태 → 메시지 항목 */
const STATUS_MESSAGE = { connected: "statusConnected", disconnected: "statusDisconnected", missing: "statusMissing" } as const;

/** 연결 알림. 그 도구에서 DevNote 가 언제부터 보이는지 알린다 */
const CONNECTED_MESSAGE = { "claude-code": "connectedClaudeCode", "claude-desktop": "connectedClaudeDesktop", codex: "connectedCodex" } as const;

/** 이름 옆 흐린 덧말. Codex 는 CLI 와 데스크톱 앱이 설정 파일 하나를 같이 쓴다. 제품 이름이라 번역하지 않는다 */
const NAME_SUFFIX: Partial<Record<AiToolId, string>> = { codex: "(CLI · Desktop)" };

/** 글을 복사하고 상태바에 알린다 */
export function copyToClipboard(value: string, notice: string): void {
  void navigator.clipboard.writeText(value).then(
    () => reportNotice({ level: "info", text: notice }),
    (cause: unknown) => reportError(shellText().couldNotCopy, cause),
  );
}

/** 줄 하나의 뼈대: 왼쪽 아이콘·이름·설명, 오른쪽 단추. details 는 줄 아래에 펼친 내용 */
export function ConnectorRow(props: {
  readonly name: string;
  readonly nameSuffix?: string | undefined;
  readonly icon: ReactNode;
  readonly description: ReactNode;
  readonly children: ReactNode;
  readonly details?: ReactNode;
}) {
  return (
    <div className="settings-connector-block" role="group" aria-label={props.name}>
      <div className="settings-item">
        <div className="settings-connector">
          <span className="settings-connector-icon" aria-hidden>
            {props.icon}
          </span>
          <div className="settings-item-text">
            <div className="settings-item-name">
              {props.name}
              {props.nameSuffix !== undefined && <span className="settings-item-name-suffix">{props.nameSuffix}</span>}
            </div>
            <div className="settings-item-description">{props.description}</div>
          </div>
        </div>
        <div className="settings-item-control">{props.children}</div>
      </div>
      {props.details}
    </div>
  );
}

function CopyButton({ value, label }: { readonly value: string; readonly label: string }) {
  return (
    <button type="button" className="settings-icon-button" aria-label={label} title={label} onClick={() => copyToClipboard(value, shellText().copied)}>
      <Copy size={13} aria-hidden />
    </button>
  );
}

/** 이름표·한 줄 코드·복사 단추 */
function CodeLine({ label, code, copyLabel }: { readonly label: string; readonly code: string; readonly copyLabel: string }) {
  return (
    <div className="settings-command">
      <span className="settings-command-label">{label}</span>
      <code title={code}>{code}</code>
      <CopyButton value={code} label={copyLabel} />
    </div>
  );
}

/** 여러 줄 설정 글과 복사 단추 */
function CodeBlock({ code }: { readonly code: string }) {
  return (
    <div className="settings-code-block">
      <pre>
        <code>{code}</code>
      </pre>
      <CopyButton value={code} label={shellText().copyConfigText} />
    </div>
  );
}

/** 설정 파일 경로와 [폴더 열기] */
function ConfigPath({ revealId, path }: { readonly revealId: AiToolId | OtherAiToolId; readonly path: string }) {
  const text = shellText();
  return (
    <div className="settings-command">
      <span className="settings-command-label">{text.configFile}</span>
      <code title={path}>{path}</code>
      <button
        type="button"
        className="settings-icon-button"
        aria-label={text.openFolder}
        title={text.openFolder}
        onClick={() => void window.devnote.aiTools.revealConfig(revealId).catch((cause: unknown) => reportError(shellText().couldNotOpenFolder, cause))}
      >
        <FolderOpen size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 설정 파일에 넣는 단계: 여는 법, 넣을 글, 그 뒤 할 일 */
function FileSteps({ open, code, after }: { readonly open: ReactNode; readonly code: string; readonly after?: string | undefined }) {
  const text = shellText();
  return (
    <ol className="settings-manual-steps">
      <li>{open}</li>
      <li>
        <p className="settings-manual-step">{text.pasteMcpServers}</p>
        <CodeBlock code={code} />
      </li>
      {after !== undefined && (
        <li>
          <p className="settings-manual-step">{after}</p>
        </li>
      )}
    </ol>
  );
}

/** 파일을 열라는 단계(경로와 [폴더 열기]) */
function OpenFileStep({ revealId, path }: { readonly revealId: AiToolId | OtherAiToolId; readonly path: string }) {
  return (
    <>
      <p className="settings-manual-step">{shellText().openConfigFile}</p>
      <ConfigPath revealId={revealId} path={path} />
    </>
  );
}

/** [직접 하기]를 펼친 내용: 터미널 명령, 또는 설정 파일에 넣는 단계(설계서 11.7절) */
function ManualSetup({ tool, manual }: { readonly tool: AiTool; readonly manual: AiToolManual }) {
  const text = shellText();
  const { commands, file } = manual;
  return (
    <div className="settings-manual">
      {commands !== undefined && (
        <>
          <p className="settings-manual-step">{text.runInTerminal}</p>
          <div className="settings-commands">
            <CodeLine label={text.connect} code={commands.add} copyLabel={text.copyCommand(text.connect)} />
            <CodeLine label={text.check} code={commands.check} copyLabel={text.copyCommand(text.check)} />
            <CodeLine label={text.disconnect} code={commands.remove} copyLabel={text.copyCommand(text.disconnect)} />
          </div>
        </>
      )}
      {file !== undefined && commands !== undefined && (
        <>
          <p className="settings-manual-step">{text.codexWithoutCli}</p>
          <ConfigPath revealId={tool.id} path={file.path} />
          <CodeBlock code={file.text} />
        </>
      )}
      {file !== undefined && commands === undefined && (
        <FileSteps open={<OpenFileStep revealId={tool.id} path={file.path} />} code={file.text} after={text.restartClaudeDesktop} />
      )}
    </div>
  );
}

/** [연결]로 등록하는 도구 한 줄. 줄마다 상태를 따로 확인해 먼저 끝난 줄부터 보인다(설계서 11.7절) */
export function AiToolRow({ tool }: { readonly tool: AiTool }) {
  const text = shellText();
  const [info, setInfo] = useState<AiToolInfo | null>(null);
  const [manual, setManual] = useState<AiToolManual | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    let open = true;
    // [직접 하기]는 바로 채우고, 상태는 따로 기다린다(Claude Code 는 1~2초)
    void window.devnote.aiTools.manual(tool.id).then(
      (next) => open && setManual(next),
      (cause: unknown) => reportError(shellText().couldNotCheckTool(tool.name), cause),
    );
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

  const status = info?.status ?? null;
  return (
    <ConnectorRow
      name={tool.name}
      nameSuffix={NAME_SUFFIX[tool.id]}
      icon={tool.kind === "terminal" ? <SquareTerminal size={17} /> : <AppWindow size={17} />}
      description={<span className={status === "connected" ? "settings-status connected" : "settings-status"}>{status === null ? text.checking : text[STATUS_MESSAGE[status]]}</span>}
      details={manualOpen && manual !== null ? <ManualSetup tool={tool} manual={manual} /> : undefined}
    >
      {manual !== null && (
        <button type="button" className="settings-disclosure" aria-expanded={manualOpen} onClick={() => setManualOpen((open) => !open)}>
          {manualOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
          {text.manualSetup}
        </button>
      )}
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
      {status === null && (
        <button type="button" className="settings-button primary" disabled>
          {text.connect}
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

/** LM Studio 처럼 파일 위치 대신 앱 안 메뉴로 여는 도구의 첫 단계 */
const OPEN_IN_APP: Partial<Record<OtherAiToolId, "openLmStudioMcp">> = { "lm-studio": "openLmStudioMcp" };

/** [연결] 없이 [직접 하기]로만 안내하는 도구들. 도구를 고르면 그 도구에 넣는 곳과 글을 보인다(설계서 11.7절) */
export function OtherAiToolsRow() {
  const text = shellText();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<OtherAiToolId>("cursor");
  const [guides, setGuides] = useState<Record<OtherAiToolId, OtherAiToolGuide> | null>(null);

  const toggle = (): void => {
    if (!open && guides === null) void window.devnote.aiTools.otherTools().then(setGuides, (cause: unknown) => reportError(shellText().couldNotCheckTool(shellText().otherAiTools), cause));
    setOpen((current) => !current);
  };

  const guide = guides?.[chosen];
  const inApp = OPEN_IN_APP[chosen];
  return (
    <ConnectorRow
      name={text.otherAiTools}
      icon={<Plug size={17} />}
      description={text.otherAiToolsDescription}
      details={
        open && guide !== undefined ? (
          <div className="settings-manual">
            <div className="settings-command">
              <span className="settings-command-label">{text.otherToolLabel}</span>
              <SelectMenu
                triggerClassName="settings-select"
                label={text.otherToolLabel}
                value={chosen}
                options={OTHER_AI_TOOLS.map((tool) => ({ value: tool.id, label: tool.name }))}
                onChange={setChosen}
                width={200}
              />
            </div>
            <FileSteps
              open={
                guide.path === null || inApp !== undefined ? <p className="settings-manual-step">{inApp === undefined ? text.openConfigFile : text[inApp]}</p> : <OpenFileStep revealId={chosen} path={guide.path} />
              }
              code={guide.text}
            />
          </div>
        ) : undefined
      }
    >
      <button type="button" className="settings-disclosure" aria-expanded={open} onClick={toggle}>
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
        {text.manualSetup}
      </button>
    </ConnectorRow>
  );
}
