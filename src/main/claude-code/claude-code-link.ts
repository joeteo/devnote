import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { app } from "electron";
import type { ClaudeCodeInfo, ClaudeCodeStatus } from "@shared/ipc/contract.js";
import { isAutoApproved, setAutoApproved } from "./claude-code-permissions.js";

/**
 * Claude Code 연결(설계서 11.7절). Claude Code 의 CLI(claude mcp add·get·remove)로 DevNote MCP 서버를 사용자 범위에 등록한다.
 * 등록은 설정 파일을 직접 고치지 않는다. 등록 형식은 Claude Code 가 정하고 바꿀 수 있기 때문이다.
 * "묻지 않기" 허용 규칙만 CLI 가 없어 claude-code-permissions 가 사용자 설정 파일에서 넣고 뺀다.
 */

export const MCP_SERVER_NAME = "devnote";
const TIMEOUT_MS = 30_000;

interface Launch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

/** Claude Code 가 띄울 명령: 이 실행 파일을 Node 모드로, MCP 스크립트와 앱 설정 폴더(지금 연 Vault 를 읽는다)를 넘긴다 */
function mcpLaunch(): Launch {
  return {
    command: process.execPath,
    args: [join(app.getAppPath(), "out", "main", "mcp.js"), "--user-data", app.getPath("userData")],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}

/** claude 실행 파일. 앱은 셸의 PATH 를 다 받지 못할 수 있어(macOS 에서 Finder 로 띄운 경우) 흔한 설치 위치도 본다 */
function findClaudeCli(): string | null {
  const override = process.env["DEVNOTE_CLAUDE_CLI"];
  if (override !== undefined) return override === "" ? null : override;
  const names = process.platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  const folders = [
    ...(process.env["PATH"] ?? "").split(delimiter),
    join(homedir(), ".local", "bin"),
    ...(process.platform === "win32" ? [join(process.env["APPDATA"] ?? "", "npm")] : ["/usr/local/bin", "/opt/homebrew/bin", join(homedir(), ".npm-global", "bin")]),
  ].filter((folder) => folder !== "");
  for (const folder of folders) {
    for (const name of names) {
      const candidate = join(folder, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** 사람이 터미널에 붙여 넣을 한 줄. 빈칸이 든 인자는 따옴표로 감싼다 */
function shellLine(parts: readonly string[]): string {
  return parts.map((part) => (/[\s"]/.test(part) ? `"${part}"` : part)).join(" ");
}

function addArgs(launch: Launch): string[] {
  const env = Object.entries(launch.env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  // -e 뒤에 이름이 바로 오면 환경 변수로 읽힐 수 있어 --scope 를 사이에 둔다
  return ["mcp", "add", ...env, "--scope", "user", MCP_SERVER_NAME, "--", launch.command, ...launch.args];
}

interface CliResult {
  readonly code: number | null;
  readonly output: string;
}

function runClaude(cli: string, args: readonly string[]): Promise<CliResult> {
  // npm 으로 깐 claude.cmd 는 cmd.exe 로만 띄울 수 있다. 인자는 모두 따옴표로 감싼다(경로에 따옴표는 올 수 없다)
  const batch = /\.(cmd|bat)$/i.test(cli);
  const child = batch
    ? spawn("cmd.exe", ["/d", "/s", "/c", `"${[cli, ...args].map((part) => `"${part}"`).join(" ")}"`], { windowsVerbatimArguments: true, windowsHide: true })
    : spawn(cli, args, { windowsHide: true });
  return new Promise((resolve) => {
    let output = "";
    const collect = (chunk: Buffer): void => {
      output = (output + chunk.toString("utf8")).slice(-4000);
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.on("error", (cause) => {
      clearTimeout(timer);
      resolve({ code: null, output: cause.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

/** 터미널에서 직접 할 사람을 위한 명령 세 줄 */
function commands(): ClaudeCodeInfo["commands"] {
  return {
    add: shellLine(["claude", ...addArgs(mcpLaunch())]),
    check: shellLine(["claude", "mcp", "get", MCP_SERVER_NAME]),
    remove: shellLine(["claude", "mcp", "remove", "--scope", "user", MCP_SERVER_NAME]),
  };
}

async function statusOf(cli: string | null): Promise<ClaudeCodeStatus> {
  if (cli === null) return "missing";
  // 등록되어 있으면 0, 없으면 1 로 끝난다. 등록되어 있으면 서버를 한 번 띄워 붙어 보므로 1~2초 걸린다
  const result = await runClaude(cli, ["mcp", "get", MCP_SERVER_NAME]);
  return result.code === 0 ? "connected" : "disconnected";
}

export async function claudeCodeInfo(): Promise<ClaudeCodeInfo> {
  const cli = findClaudeCli();
  return { status: await statusOf(cli), autoApprove: await isAutoApproved(MCP_SERVER_NAME), commands: commands() };
}

/**
 * 등록한다. 이미 있으면 지금 앱 위치로 다시 등록한다(앱을 옮기거나 다시 깔았을 때).
 * autoApprove: 연결할 때 사용자가 고른 "DevNote 도구를 쓸 때 묻지 않기"
 */
export async function connectClaudeCode(autoApprove: boolean): Promise<ClaudeCodeInfo> {
  const cli = findClaudeCli();
  if (cli === null) throw new Error("Claude Code가 설치되어 있지 않습니다");
  await runClaude(cli, ["mcp", "remove", "--scope", "user", MCP_SERVER_NAME]);
  const added = await runClaude(cli, addArgs(mcpLaunch()));
  if (added.code !== 0) throw new Error(added.output.trim() === "" ? "claude mcp add 가 실패했습니다" : added.output.trim());
  await setAutoApproved(MCP_SERVER_NAME, autoApprove);
  return claudeCodeInfo();
}

/** 연결된 뒤 "DevNote 도구를 쓸 때 묻지 않기" 를 바꾼다. 허용 규칙을 넣고 뺀다 */
export async function setClaudeCodeAutoApprove(allowed: boolean): Promise<ClaudeCodeInfo> {
  await setAutoApproved(MCP_SERVER_NAME, allowed);
  return claudeCodeInfo();
}

export async function disconnectClaudeCode(): Promise<ClaudeCodeInfo> {
  const cli = findClaudeCli();
  if (cli === null) throw new Error("Claude Code가 설치되어 있지 않습니다");
  const removed = await runClaude(cli, ["mcp", "remove", "--scope", "user", MCP_SERVER_NAME]);
  // 연결이 없으면 허용 규칙도 남기지 않는다. 다시 연결할 때 다시 묻는다
  await setAutoApproved(MCP_SERVER_NAME, false);
  const info = await claudeCodeInfo();
  if (info.status === "connected") throw new Error(removed.output.trim() === "" ? "claude mcp remove 가 실패했습니다" : removed.output.trim());
  return info;
}
