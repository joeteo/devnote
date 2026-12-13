import { homedir } from "node:os";
import { join } from "node:path";
import { MCP_SERVER_NAME } from "@shared/ai-tools.js";
import type { AiToolCommands } from "@shared/ipc/contract.js";
import { commandLine, findCli, runCli } from "./cli.js";
import { readTextIfExists, writeTextAtomic } from "./config-file.js";
import type { McpLaunch } from "./mcp-launch.js";
import { aiToolsText } from "./messages/index.js";

/**
 * Claude Code 연결(설계서 11.7절). CLI(claude mcp add·get·remove)로 DevNote MCP 서버를 사용자 범위에 등록한다.
 * 등록은 설정 파일을 직접 고치지 않는다(등록 형식은 Claude Code 가 정한다).
 * 지난 판이 사용자 설정(settings.json)의 permissions.allow 에 넣던 "묻지 않기" 허용 규칙은 연결 해제·앱 제거 때 지운다
 */

const REMOVE_ARGS = ["mcp", "remove", "--scope", "user", MCP_SERVER_NAME];

function addArgs(launch: McpLaunch): string[] {
  const env = Object.entries(launch.env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  // -e 뒤에 이름이 바로 오면 환경 변수로 읽힐 수 있어 --scope 를 사이에 둔다
  return ["mcp", "add", ...env, "--scope", "user", MCP_SERVER_NAME, "--", launch.command, ...launch.args];
}

/** [직접 하기]에 보일 연결·확인·해제 명령 */
export function claudeCommands(launch: McpLaunch): AiToolCommands {
  return {
    add: commandLine(["claude", ...addArgs(launch)]),
    check: commandLine(["claude", "mcp", "get", MCP_SERVER_NAME]),
    remove: commandLine(["claude", ...REMOVE_ARGS]),
  };
}

export function claudeCodeInstalled(): boolean {
  return findCli("claude") !== null;
}

/** 등록되어 있으면 0, 없으면 1 로 끝난다. 등록되어 있으면 서버를 한 번 띄워 붙어 보므로 1~2초 걸린다 */
export async function claudeCodeConnected(): Promise<boolean> {
  const cli = findCli("claude");
  return cli !== null && (await runCli(cli, ["mcp", "get", MCP_SERVER_NAME])).code === 0;
}

/** 등록한다. 이미 있으면 지금 앱 위치로 다시 등록한다 */
export async function connectClaudeCode(launch: McpLaunch): Promise<void> {
  const cli = findCli("claude");
  if (cli === null) throw new Error(aiToolsText().notInstalled("Claude Code"));
  await runCli(cli, REMOVE_ARGS);
  const added = await runCli(cli, addArgs(launch));
  if (added.code !== 0) throw new Error(added.output.trim() === "" ? aiToolsText().addFailed : added.output.trim());
}

/** 등록과 지난 판의 허용 규칙을 지운다 */
export async function disconnectClaudeCode(): Promise<void> {
  const cli = findCli("claude");
  const removed = cli === null ? null : await runCli(cli, REMOVE_ARGS);
  await removeAllowRule();
  if (removed === null) throw new Error(aiToolsText().notInstalled("Claude Code"));
  if (await claudeCodeConnected()) throw new Error(removed.output.trim() === "" ? aiToolsText().removeFailed : removed.output.trim());
}

/** 지난 판이 넣던, 이 서버의 모든 도구를 허용하는 규칙 */
export const ALLOW_RULE = `mcp__${MCP_SERVER_NAME}`;

/** Claude Code 사용자 설정 파일. Claude Code 와 같이 CLAUDE_CONFIG_DIR 을 따른다 */
export function claudeSettingsFile(): string {
  return join(process.env["CLAUDE_CONFIG_DIR"] ?? join(homedir(), ".claude"), "settings.json");
}

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === "object" && !Array.isArray(value);

/** 설정 내용(JSON 값)에 규칙이 들어 있는가 */
export function hasAllowRule(settings: unknown, rule: string): boolean {
  const allow = isObject(settings) && isObject(settings["permissions"]) ? settings["permissions"]["allow"] : undefined;
  return Array.isArray(allow) && allow.includes(rule);
}

/** 규칙을 뺀 새 설정. 다른 키와 다른 규칙의 순서는 그대로다. 설정이 객체가 아니면 고치지 않고 거부한다 */
export function withoutAllowRule(settings: unknown, rule: string): JsonObject {
  if (!isObject(settings)) throw new Error(aiToolsText().settingsUnreadable);
  const permissions = isObject(settings["permissions"]) ? settings["permissions"] : {};
  if (permissions["allow"] !== undefined && !Array.isArray(permissions["allow"])) throw new Error(aiToolsText().allowListUnreadable);
  const allow = ((permissions["allow"] as unknown[] | undefined) ?? []).filter((entry) => entry !== rule);
  return { ...settings, permissions: { ...permissions, allow } };
}

/** 파일을 읽는다. 없으면 빈 설정. 읽었는데 JSON 이 아니면 덮어쓰지 않도록 오류 */
async function readSettings(file: string): Promise<unknown> {
  const text = await readTextIfExists(file);
  if (text === null || text.trim() === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(aiToolsText().settingsNotJson(file));
  }
}

/** 허용 규칙을 뺀다. 규칙이 없으면 파일을 건드리지 않는다 */
export async function removeAllowRule(): Promise<void> {
  const file = claudeSettingsFile();
  const settings = await readSettings(file);
  if (!hasAllowRule(settings, ALLOW_RULE)) return;
  await writeTextAtomic(file, `${JSON.stringify(withoutAllowRule(settings, ALLOW_RULE), null, 2)}\n`);
}
