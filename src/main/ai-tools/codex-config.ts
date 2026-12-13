import { parse, type TomlTable } from "smol-toml";
import { MCP_SERVER_NAME } from "@shared/ai-tools.js";
import type { McpLaunch } from "./mcp-launch.js";
import { aiToolsText } from "./messages/index.js";

/**
 * Codex 연결(설계서 11.7절). config.toml 의 [mcp_servers.devnote] 구역(하위 표 포함)만 바꾸거나 지우고, 없으면 끝에 붙인다.
 * 고친 결과를 다시 읽어 devnote 만 바뀌었는지 확인한 뒤에만 돌려준다. devnote 가 점 키·인라인 표로 적혀 있으면 고치지 않는다
 */

const TABLE = "mcp_servers";

/** TOML 문자열. 백슬래시가 든 경로는 리터럴('…'), 리터럴로 못 쓰면 이스케이프한 기본 문자열 */
export function tomlString(value: string): string {
  // eslint-disable-next-line no-control-regex
  const control = /[\x00-\x1f\x7f]/.test(value);
  if (!control && !/[\\"]/.test(value)) return `"${value}"`;
  if (!control && !value.includes("'")) return `'${value}'`;
  return JSON.stringify(value);
}

/** 넣을 구역 글(줄바꿈 \n, 끝 줄바꿈 없음). [연결 설정 복사]도 이 글을 쓴다 */
export function codexSection(launch: McpLaunch): string {
  const env = Object.entries(launch.env).map(([key, value]) => `${key} = ${tomlString(value)}`);
  return [
    `[${TABLE}.${MCP_SERVER_NAME}]`,
    `command = ${tomlString(launch.command)}`,
    `args = [${launch.args.map(tomlString).join(", ")}]`,
    `env = { ${env.join(", ")} }`,
  ].join("\n");
}

function parseConfig(text: string, file: string): TomlTable {
  try {
    return parse(text);
  } catch {
    throw new Error(aiToolsText().configNotToml(file));
  }
}

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);

/** devnote 항목. 없으면 undefined */
export function codexServerIn(text: string, file: string): unknown {
  const servers = parseConfig(text, file)[TABLE];
  return isTable(servers) ? servers[MCP_SERVER_NAME] : undefined;
}

/** 머리글의 키 경로. 머리글이 아니면 undefined, 읽을 수 없는 꼴이면 null */
function headerKey(line: string): string[] | null | undefined {
  const match = /^\s*\[\[?(.*?)\]\]?\s*(?:#.*)?$/.exec(line);
  if (match === null) return undefined;
  const parts: string[] = [];
  const pattern = /\s*(?:([A-Za-z0-9_-]+)|"((?:[^"\\]|\\.)*)"|'([^']*)')\s*(\.|$)/y;
  const source = match[1] ?? "";
  while (pattern.lastIndex < source.length) {
    const part = pattern.exec(source);
    if (part === null) return null;
    parts.push(part[1] ?? (part[2] !== undefined ? (JSON.parse(`"${part[2]}"`) as string) : (part[3] ?? "")));
    if (part[4] === "") break;
  }
  return parts.length === 0 ? null : parts;
}

const isComment = (line: string): boolean => /^\s*(#.*)?$/.test(line);

interface Header {
  readonly line: number;
  readonly ours: boolean;
}

/** 머리글 줄들. 여러 줄 문자열 안의 줄은 건너뛴다 */
function headersOf(lines: readonly string[]): Header[] {
  const headers: Header[] = [];
  let open: '"""' | "'''" | null = null;
  lines.forEach((line, index) => {
    if (open === null) {
      const key = headerKey(line);
      if (key !== undefined) headers.push({ line: index, ours: key !== null && key[0] === TABLE && key[1] === MCP_SERVER_NAME });
    }
    for (const quote of ['"""', "'''"] as const) {
      if (open !== null && open !== quote) continue;
      if (line.split(quote).length % 2 === 0) open = open === null ? quote : null;
    }
  });
  return headers;
}

/** devnote 를 뺀 설정. 비교용 */
function withoutOurs(config: TomlTable): unknown {
  const servers = config[TABLE];
  if (!isTable(servers)) return config;
  const rest = Object.fromEntries(Object.entries(servers).filter(([key]) => key !== MCP_SERVER_NAME));
  const others = Object.fromEntries(Object.entries(config).filter(([key]) => key !== TABLE));
  return Object.keys(rest).length === 0 ? others : { ...others, [TABLE]: rest };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return String(a) === String(b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  if (isTable(a) && isTable(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && sameValue(a[key], b[key]));
  }
  return Object.is(a, b);
}

const isBlank = (line: string | undefined): boolean => line !== undefined && line.trim() === "";

/** launch 로 구역을 넣은(undefined 면 뺀) 새 설정 글. devnote 구역 밖의 글자는 그대로 둔다 */
export function withCodexServer(text: string, launch: McpLaunch | undefined, file: string): string {
  const before = parseConfig(text, file);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const headers = headersOf(lines);
  const ours = headers.filter((header) => header.ours);
  if (codexServerIn(text, file) !== undefined && ours.length === 0) throw new Error(aiToolsText().codexOtherForm(file));

  // 뒤에서부터 지운다. 구역 끝의 빈 줄·주석은 다음 표의 것으로 보고 남긴다
  let insertAt: number | null = null;
  for (const header of [...ours].reverse()) {
    const next = headers.find((other) => other.line > header.line)?.line ?? lines.length;
    let last = next - 1;
    while (last > header.line && isComment(lines[last] ?? "")) last -= 1;
    lines.splice(header.line, last - header.line + 1);
    // 앞이 빈 줄(또는 파일 처음)이면 지운 자리 뒤의 빈 줄은 겹치므로 지운다. 파일 끝 줄바꿈은 남긴다
    while (header.line < lines.length - 1 && isBlank(lines[header.line]) && (header.line === 0 || isBlank(lines[header.line - 1]))) lines.splice(header.line, 1);
    insertAt = header.line;
  }
  // 파일 끝 구역을 지웠으면 끝에 남은 빈 줄을 하나로
  if (insertAt !== null && insertAt >= lines.length - 1) while (lines.length >= 2 && isBlank(lines[lines.length - 1]) && isBlank(lines[lines.length - 2])) lines.pop();

  if (launch !== undefined) {
    const section = codexSection(launch).split("\n");
    if (insertAt === null) {
      while (lines.length > 0 && isBlank(lines[lines.length - 1])) lines.pop();
      lines.push(...(lines.length > 0 ? [""] : []), ...section, "");
    } else {
      const gapBefore = insertAt > 0 && !isBlank(lines[insertAt - 1]) ? [""] : [];
      const gapAfter = insertAt < lines.length - 1 && !isBlank(lines[insertAt]) ? [""] : [];
      lines.splice(insertAt, 0, ...gapBefore, ...section, ...gapAfter);
    }
  }

  const next = lines.join(eol);
  let after: TomlTable;
  try {
    after = parse(next);
  } catch {
    throw new Error(aiToolsText().codexCheckFailed(file));
  }
  const expected = launch === undefined ? undefined : { command: launch.command, args: [...launch.args], env: { ...launch.env } };
  const servers = after[TABLE];
  const written = isTable(servers) ? servers[MCP_SERVER_NAME] : undefined;
  if (!sameValue(written, expected) || !sameValue(withoutOurs(after), withoutOurs(before))) throw new Error(aiToolsText().codexCheckFailed(file));
  return next;
}
