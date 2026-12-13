import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { app, ipcMain, shell } from "electron";
import { isAiToolId, isOtherAiToolId, type AiToolId } from "@shared/ai-tools.js";
import { AI_TOOLS_CHANNEL, type AiToolInfo } from "@shared/ipc/contract.js";
import { mcpLaunch, type McpLaunch } from "@main/ai-tools/mcp-launch.js";
import { otherToolGuides } from "@main/ai-tools/other-tools.js";
import { aiToolLink, currentPlace } from "@main/ai-tools/tools.js";

/** 설정 창 "MCP" 의 AI 도구 줄들(설계서 11.7절) */

function launch(): McpLaunch {
  return mcpLaunch({ execPath: process.execPath, appPath: app.getAppPath(), userData: app.getPath("userData") });
}

async function infoOf(id: AiToolId): Promise<AiToolInfo> {
  const link = aiToolLink(id);
  if (!(await link.installed())) return { status: "missing" };
  return { status: (await link.connected()) ? "connected" : "disconnected" };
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
  ipcMain.handle(AI_TOOLS_CHANNEL.manual, (_event, id: unknown) => aiToolLink(toolId(id)).manual(launch()));
  ipcMain.handle(AI_TOOLS_CHANNEL.revealConfig, async (_event, id: unknown) => {
    const file = isOtherAiToolId(id) ? otherToolGuides(launch(), currentPlace())[id].path : aiToolLink(toolId(id)).configFile;
    if (file === null) return;
    if (existsSync(file)) return shell.showItemInFolder(file);
    await mkdir(dirname(file), { recursive: true });
    await shell.openPath(dirname(file));
  });
  ipcMain.handle(AI_TOOLS_CHANNEL.otherTools, () => otherToolGuides(launch(), currentPlace()));
  return () => {
    for (const channel of Object.values(AI_TOOLS_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
