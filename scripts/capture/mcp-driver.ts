import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";
import { ROOT } from "./recorder.js";

const ELECTRON_BINARY: Readonly<Record<string, string>> = { win32: "electron.exe", darwin: join("Electron.app", "Contents", "MacOS", "Electron") };
const ELECTRON = join(ROOT, "node_modules", "electron", "dist", ELECTRON_BINARY[process.platform] ?? "electron");
const MCP_SCRIPT = join(ROOT, "out", "main", "mcp.js");

type Answer = { readonly id: number; readonly result?: { content?: { text: string }[]; isError?: boolean } };

/**
 * AI 장면에서 Claude Code 대신 DevNote MCP 서버를 부른다. 앱이 켜진 채 AI 가 노트를 만드는 모습을 실제로 찍기 위해서다.
 * 빌드한 서버(out/main/mcp.js)를 Claude Code 와 같은 방식(표준 입출력 JSON-RPC)으로 띄운다
 */
export class McpDriver {
  private buffer = "";
  private stderr = "";
  private next = 1;
  private readonly waiting = new Map<number, (answer: Answer) => void>();

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      for (let at = this.buffer.indexOf("\n"); at >= 0; at = this.buffer.indexOf("\n")) {
        const message = JSON.parse(this.buffer.slice(0, at)) as Answer;
        this.buffer = this.buffer.slice(at + 1);
        this.waiting.get(message.id)?.(message);
        this.waiting.delete(message.id);
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });
  }

  static async start(vault: string, trash: string): Promise<McpDriver> {
    const child = spawn(ELECTRON, [MCP_SCRIPT, "--vault", vault], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", DEVNOTE_TRASH: trash } });
    const driver = new McpDriver(child);
    await driver.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "capture", version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    return driver;
  }

  /** 도구를 불러 결과 글을 돌려준다. 오류면 던진다 */
  async tool(name: string, args: Record<string, unknown>): Promise<string> {
    const answer = await this.request("tools/call", { name, arguments: args });
    const text = answer.result?.content?.[0]?.text ?? "";
    if (answer.result?.isError === true) throw new Error(`${name}: ${text}`);
    return text;
  }

  async close(): Promise<void> {
    if (this.child.exitCode !== null) return;
    const exited = new Promise((done) => this.child.once("exit", done));
    this.child.stdin.end();
    await exited;
  }

  private request(method: string, params: unknown): Promise<Answer> {
    const id = this.next++;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`MCP ${method} 가 답하지 않았다.\n${this.stderr}`)), 15_000);
      this.waiting.set(id, (answer) => {
        clearTimeout(timer);
        done(answer);
      });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }
}
