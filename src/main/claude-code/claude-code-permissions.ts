import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { claudeCodeText } from "./messages/index.js";

/**
 * "DevNote 도구를 쓸 때 묻지 않기"(설계서 11.7절). Claude Code 사용자 설정(settings.json)의 permissions.allow 에
 * DevNote MCP 서버 규칙 하나를 넣고 뺀다. 허용 규칙을 정하는 CLI 가 없어 이 항목만 파일에서 고치고, 나머지 설정은 그대로 둔다
 */

/** 이 서버의 모든 도구를 허용하는 규칙 */
export function allowRuleOf(serverName: string): string {
  return `mcp__${serverName}`;
}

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

/** 규칙을 넣거나 뺀 새 설정. 다른 키와 다른 규칙의 순서는 그대로다. 설정이 객체가 아니면 고치지 않고 거부한다 */
export function withAllowRule(settings: unknown, rule: string, allowed: boolean): JsonObject {
  if (!isObject(settings)) throw new Error(claudeCodeText().settingsUnreadable);
  const permissions = isObject(settings["permissions"]) ? settings["permissions"] : {};
  if (permissions["allow"] !== undefined && !Array.isArray(permissions["allow"])) throw new Error(claudeCodeText().allowListUnreadable);
  const current = (permissions["allow"] as unknown[] | undefined) ?? [];
  const without = current.filter((entry) => entry !== rule);
  const allow = allowed ? [...without, rule] : without;
  return { ...settings, permissions: { ...permissions, allow } };
}

/** 파일을 읽는다. 없으면 빈 설정. 읽었는데 JSON 이 아니면 덮어쓰지 않도록 오류 */
async function readSettings(file: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw cause;
  }
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(claudeCodeText().settingsNotJson(file));
  }
}

export async function isAutoApproved(serverName: string): Promise<boolean> {
  try {
    return hasAllowRule(await readSettings(claudeSettingsFile()), allowRuleOf(serverName));
  } catch {
    return false;
  }
}

/** 규칙을 넣거나 뺀다. 바꿀 것이 없으면 파일을 건드리지 않는다. 다른 이름으로 쓴 뒤 바꿔 끼워 반쯤 쓴 파일이 남지 않게 한다 */
export async function setAutoApproved(serverName: string, allowed: boolean): Promise<void> {
  const file = claudeSettingsFile();
  const settings = await readSettings(file);
  const rule = allowRuleOf(serverName);
  if (hasAllowRule(settings, rule) === allowed) return;
  const next = withAllowRule(settings, rule, allowed);
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.devnote-${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  await rename(temporary, file);
}
