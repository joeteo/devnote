import { join } from "node:path";
import { MCP_SERVER_NAME } from "@shared/ai-tools.js";

/** AI 도구가 DevNote MCP 서버를 띄우는 항목(설계서 11.7절). 모든 도구에 같은 것을 넣는다 */

export interface McpLaunch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

export interface AppPaths {
  /** 앱 실행 파일 */
  readonly execPath: string;
  /** app.getAppPath(): out/main/mcp.js 가 든 곳 */
  readonly appPath: string;
  /** 앱 설정 폴더. MCP 서버가 여기서 지금 연 Vault 를 읽는다 */
  readonly userData: string;
}

/** 이 실행 파일을 Node 모드로, MCP 스크립트와 앱 설정 폴더를 넘긴다 */
export function mcpLaunch(paths: AppPaths): McpLaunch {
  return {
    command: paths.execPath,
    args: [join(paths.appPath, "out", "main", "mcp.js"), "--user-data", paths.userData],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}

/** JSON 설정(mcpServers)에 넣는 값 */
export function mcpServerEntry(launch: McpLaunch): { command: string; args: string[]; env: Record<string, string> } {
  return { command: launch.command, args: [...launch.args], env: { ...launch.env } };
}

/** mcpServers 로 감싼 JSON. Claude Desktop 과 대부분의 MCP 도구가 받는 꼴이다 */
export function mcpServersJson(launch: McpLaunch): string {
  return JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: mcpServerEntry(launch) } }, null, 2);
}
