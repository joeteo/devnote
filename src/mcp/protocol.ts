import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";

/**
 * MCP(Model Context Protocol) stdio 서버. 줄마다 JSON-RPC 2.0 메시지 하나다.
 * DevNote 는 도구(tools)만 내놓으므로 initialize·ping·tools/list·tools/call 만 다룬다.
 * 도구 호출은 한 줄로 차례를 지켜 돈다(같은 노트를 두 호출이 함께 고치지 않게).
 */

export interface ToolSpec {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  /** 읽기만 한다. 클라이언트가 허락을 덜 묻는 데 쓴다 */
  readonly readOnly: boolean;
  /** 지우거나 덮어쓴다 */
  readonly destructive?: boolean;
  run(args: Readonly<Record<string, unknown>>): Promise<string>;
}

/** AI 가 읽고 스스로 고칠 수 있는 실패. 도구 결과의 isError 로 돌려준다 */
export class ToolError extends Error {}

export interface ServerInfo {
  readonly name: string;
  readonly version: string;
  /** 세션을 시작할 때 AI 에게 읽히는 안내. Claude Code 는 4,096자까지 읽는다 */
  readonly instructions: string;
}

/** 새것부터. 클라이언트가 고른 판이 여기 있으면 그것으로, 없으면 맨 앞 것으로 답한다 */
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

type Id = string | number;

interface Request {
  readonly id?: Id | null;
  readonly method?: unknown;
  readonly params?: unknown;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const asRecord = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function createDispatcher(info: ServerInfo, tools: readonly ToolSpec[]): (method: string, params: unknown) => Promise<unknown> {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  return async (method, params) => {
    switch (method) {
      case "initialize": {
        const requested = asRecord(params)["protocolVersion"];
        const protocolVersion = (SUPPORTED_PROTOCOL_VERSIONS as readonly unknown[]).includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
        return {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: info.name, version: info.version },
          instructions: info.instructions,
        };
      }
      case "ping":
        return {};
      case "tools/list":
        return {
          tools: tools.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: { title: tool.title, readOnlyHint: tool.readOnly, destructiveHint: tool.destructive === true, openWorldHint: false },
          })),
        };
      case "tools/call": {
        const call = asRecord(params);
        const tool = typeof call["name"] === "string" ? byName.get(call["name"]) : undefined;
        if (tool === undefined) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${String(call["name"])}`);
        try {
          const text = await tool.run(asRecord(call["arguments"]));
          return { content: [{ type: "text", text }], isError: false };
        } catch (cause) {
          const text = cause instanceof ToolError ? cause.message : `Couldn't complete the request: ${errorText(cause)}`;
          return { content: [{ type: "text", text }], isError: true };
        }
      }
      default:
        throw new RpcError(METHOD_NOT_FOUND, `Method not supported: ${method}`);
    }
  };
}

/** 입력이 끝나면(클라이언트가 닫으면) 풀린다 */
export function serveStdio(info: ServerInfo, tools: readonly ToolSpec[], input: Readable, output: Writable): Promise<void> {
  const dispatch = createDispatcher(info, tools);
  let queue: Promise<unknown> = Promise.resolve();
  const send = (message: unknown): void => {
    output.write(`${JSON.stringify(message)}\n`);
  };

  const handle = async (message: Request): Promise<unknown> => {
    const isRequest = message.id !== undefined && message.id !== null;
    if (typeof message.method !== "string") {
      return isRequest ? { jsonrpc: "2.0", id: message.id, error: { code: INVALID_REQUEST, message: "Missing method" } } : null;
    }
    // 알림(initialized·cancelled 등)은 답하지 않는다
    if (!isRequest) return null;
    try {
      return { jsonrpc: "2.0", id: message.id, result: await dispatch(message.method, message.params) };
    } catch (cause) {
      const code = cause instanceof RpcError ? cause.code : -32603;
      return { jsonrpc: "2.0", id: message.id, error: { code, message: errorText(cause) } };
    }
  };

  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (line.trim() === "") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: PARSE_ERROR, message: "Invalid JSON" } });
      return;
    }
    queue = queue.then(async () => {
      if (Array.isArray(parsed)) {
        const answers = (await Promise.all(parsed.map((item) => handle(asRecord(item))))).filter((answer) => answer !== null);
        if (answers.length > 0) send(answers);
        return;
      }
      const answer = await handle(asRecord(parsed));
      if (answer !== null) send(answer);
    });
  });
  return new Promise((resolve) => lines.on("close", () => void queue.then(() => resolve())));
}
