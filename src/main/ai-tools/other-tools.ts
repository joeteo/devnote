import type { OtherAiToolId } from "@shared/ai-tools.js";
import { MCP_SERVER_NAME } from "@shared/ai-tools.js";
import type { OtherAiToolGuide } from "@shared/ipc/contract.js";
import { mcpServerEntry, mcpServersJson, type McpLaunch } from "./mcp-launch.js";
import { pathOf, type Place } from "./tools.js";

/**
 * "다른 AI 도구" 의 [직접 하기](설계서 11.7절). 앱은 이 도구들의 설정을 고치지 않고 넣는 곳과 글만 보인다.
 * 위치와 꼴은 각 도구의 공식 문서를 따른다. LM Studio 는 파일 위치를 밝히지 않고 앱 안 메뉴로 연다
 */
export function otherToolGuides(launch: McpLaunch, place: Place): Record<OtherAiToolId, OtherAiToolGuide> {
  const path = pathOf(place);
  const copilotHome = place.env["COPILOT_HOME"];
  // VS Code(Copilot) 는 type 이 있어야 한다
  const copilotText = JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { type: "stdio", ...mcpServerEntry(launch) } } }, null, 2);
  return {
    cursor: { path: path.join(place.home, ".cursor", "mcp.json"), text: mcpServersJson(launch) },
    vscode: { path: path.join(copilotHome !== undefined && copilotHome !== "" ? copilotHome : path.join(place.home, ".copilot"), "mcp-config.json"), text: copilotText },
    "gemini-cli": { path: path.join(place.home, ".gemini", "settings.json"), text: mcpServersJson(launch) },
    "lm-studio": { path: null, text: mcpServersJson(launch) },
  };
}
