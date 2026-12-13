import { MCP_SERVER_NAME } from "@shared/ai-tools.js";
import type { AiToolCommands } from "@shared/ipc/contract.js";
import { commandLine } from "./cli.js";
import type { McpLaunch } from "./mcp-launch.js";

/** [직접 하기]에 보일 Codex CLI 명령. CLI 도 config.toml 의 같은 구역을 쓴다(설계서 11.7절) */
export function codexCommands(launch: McpLaunch): AiToolCommands {
  const env = Object.entries(launch.env).flatMap(([key, value]) => ["--env", `${key}=${value}`]);
  return {
    add: commandLine(["codex", "mcp", "add", MCP_SERVER_NAME, ...env, "--", launch.command, ...launch.args]),
    check: commandLine(["codex", "mcp", "get", MCP_SERVER_NAME]),
    remove: commandLine(["codex", "mcp", "remove", MCP_SERVER_NAME]),
  };
}
