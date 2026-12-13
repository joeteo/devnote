import { app, ipcMain } from "electron";
import { isAiToolId, type AiToolId } from "@shared/ai-tools.js";
import { AI_TOOLS_CHANNEL, type AiToolInfo } from "@shared/ipc/contract.js";
import { isAutoApproved, setAutoApproved } from "@main/ai-tools/claude-code.js";
import { mcpLaunch, mcpServersJson, type McpLaunch } from "@main/ai-tools/mcp-launch.js";
import { aiToolLink } from "@main/ai-tools/tools.js";

/** 설정 창 "MCP" 의 AI 도구 줄들(설계서 11.7절) */

function launch(): McpLaunch {
  return mcpLaunch({ execPath: process.execPath, appPath: app.getAppPath(), userData: app.getPath("userData") });
}

async function infoOf(id: AiToolId): Promise<AiToolInfo> {
  const link = aiToolLink(id);
  const copy = link.copy(launch());
  if (!(await link.installed())) return { status: "missing", autoApprove: false, copy };
  const [connected, autoApprove] = await Promise.all([link.connected(), id === "claude-code" ? isAutoApproved() : false]);
  return { status: connected ? "connected" : "disconnected", autoApprove, copy };
}

function toolId(value: unknown): AiToolId {
  if (!isAiToolId(value)) throw new Error(`unknown AI tool: ${String(value)}`);
  return value;
}

export function registerAiToolsChannel(): () => void {
  ipcMain.handle(AI_TOOLS_CHANNEL.info, (_event, id: unknown) => infoOf(toolId(id)));
  ipcMain.handle(AI_TOOLS_CHANNEL.connect, async (_event, id: unknown, autoApprove: unknown) => {
    await aiToolLink(toolId(id)).connect(launch(), autoApprove === true);
    return infoOf(toolId(id));
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.disconnect, async (_event, id: unknown) => {
    await aiToolLink(toolId(id)).disconnect();
    return infoOf(toolId(id));
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.setAutoApprove, async (_event, id: unknown, allowed: unknown) => {
    if (toolId(id) !== "claude-code") throw new Error(`${String(id)} has no auto-approve setting`);
    await setAutoApproved(allowed === true);
    return infoOf("claude-code");
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.genericConfig, () => mcpServersJson(launch()));
  return () => {
    for (const channel of Object.values(AI_TOOLS_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
