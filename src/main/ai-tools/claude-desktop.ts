import { applyEdits, format, modify, parse, type FormattingOptions, type ParseError } from "jsonc-parser";
import { MCP_SERVER_NAME } from "@shared/ai-tools.js";
import { aiToolsText } from "./messages/index.js";

/**
 * Claude Desktop 연결(설계서 11.7절). claude_desktop_config.json 의 mcpServers 에 devnote 키 하나만 글자 단위로 넣고 뺀다.
 * 다른 항목·주석·들여쓰기는 그대로다. JSON 으로 읽히지 않거나 mcpServers 가 객체가 아니면 고치지 않는다
 */

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** 설정 내용을 읽어 mcpServers 를 돌려준다(없으면 undefined). 형식이 틀리면 파일 경로와 함께 오류 */
function serversIn(text: string, file: string): Record<string, unknown> | undefined {
  if (text.trim() === "") return undefined;
  const errors: ParseError[] = [];
  const config: unknown = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0 || !isObject(config)) throw new Error(aiToolsText().configNotJson(file));
  const servers = config["mcpServers"];
  if (servers === undefined) return undefined;
  if (!isObject(servers)) throw new Error(aiToolsText().mcpServersNotObject(file));
  return servers;
}

/** devnote 항목. 없으면 undefined */
export function desktopServerIn(text: string, file: string): unknown {
  return serversIn(text, file)?.[MCP_SERVER_NAME];
}

/** 파일이 쓰는 줄바꿈과 들여쓰기. 처음 들여쓴 줄을 따르고, 없으면 공백 2칸 */
function formattingOf(text: string): FormattingOptions {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = /^([ \t]+)\S/m.exec(text)?.[1];
  if (indent?.startsWith("\t") === true) return { insertSpaces: false, tabSize: 1, eol };
  return { insertSpaces: true, tabSize: indent?.length ?? 2, eol };
}

/**
 * entry 를 넣은(undefined 면 뺀) 새 설정 글. 다른 글자는 그대로 둔다.
 * modify 의 서식 맞추기는 넣은 글이 걸친 줄 전체(앞 항목까지)를 다시 쓰므로, 넣은 글을 새 줄에서 시작하게 한 뒤 그 범위만 맞춘다
 */
export function withDesktopServer(text: string, entry: unknown, file: string): string {
  serversIn(text, file);
  const base = text.trim() === "" ? "{}" : text;
  const options = formattingOf(base);
  let next = base;
  for (const change of modify(base, ["mcpServers", MCP_SERVER_NAME], entry, {}).reverse()) {
    // 앞 항목 줄의 들여쓰기를 따라야 서식 맞추기가 같은 깊이로 시작한다
    const lineStart = next.lastIndexOf("\n", change.offset - 1) + 1;
    const indent = /^[ \t]*/.exec(next.slice(lineStart))?.[0] ?? "";
    const content = change.content.startsWith(",") ? `,${options.eol ?? "\n"}${indent}${change.content.slice(1)}` : change.content;
    next = next.slice(0, change.offset) + content + next.slice(change.offset + change.length);
    // 앞 항목 뒤에 붙인 글은 그 글만, 빈 객체에 넣거나 바꾸거나 뺀 자리는 앞뒤 괄호·쉼표까지 맞춘다
    const appended = content.startsWith(",");
    let start = appended ? change.offset + 1 + (options.eol ?? "\n").length + indent.length : change.offset;
    let end = change.offset + content.length;
    if (!appended) {
      while (start > 0 && /\s/.test(next[start - 1] ?? "")) start -= 1;
      start = Math.max(0, start - 1);
      while (end < next.length && /\s/.test(next[end] ?? "")) end += 1;
      end = Math.min(next.length, end + 1);
    }
    next = applyEdits(next, format(next, { offset: start, length: end - start }, options));
  }
  return text.trim() === "" ? `${next}\n` : next;
}
