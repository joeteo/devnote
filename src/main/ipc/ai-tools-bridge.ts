import { app, ipcMain } from "electron";
import { isAiToolId, type AiToolId } from "@shared/ai-tools.js";
import { AI_TOOLS_CHANNEL, type AiToolInfo } from "@shared/ipc/contract.js";
import { mcpLaunch, mcpServersJson, type McpLaunch } from "@main/ai-tools/mcp-launch.js";
import { aiToolLink } from "@main/ai-tools/tools.js";

/** 설정 창 "MCP" 의 AI 도구 줄들(설계서 11.7절) */

function launch(): McpLaunch {
  return mcpLaunch({ execPath: process.execPath, appPath: app.getAppPath(), userData: app.getPath("userData") });
}

async function infoOf(id: AiToolId): Promise<AiToolInfo> {
  const link = aiToolLink(id);
  const copy = link.copy(launch());
  if (!(await link.installed())) return { status: "missing", copy };
  return { status: (await link.connected()) ? "connected" : "disconnected", copy };
}

function toolId(value: unknown): AiToolId {
  if (!isAiToolId(value)) throw new Error(`unknown AI tool: ${String(value)}`);
  return value;
}

export function registerAiToolsChannel(): () => void {
  ipcMain.handle(AI_TOOLS_CHANNEL.info, (_event, id: unknown) => infoOf(toolId(id)));
  ipcMain.handle(AI_TOOLS_CHANNEL.connect, async (_event, id: unknown) => {
    await aiToolLink(toolId(id)).connect(launch());
    return infoOf(toolId(id));
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.disconnect, async (_event, id: unknown) => {
    await aiToolLink(toolId(id)).disconnect();
    return infoOf(toolId(id));
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.genericConfig, () => mcpServersJson(launch()));
  return () => {
    for (const channel of Object.values(AI_TOOLS_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
