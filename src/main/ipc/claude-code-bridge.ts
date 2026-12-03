import { ipcMain } from "electron";
import { CLAUDE_CODE_CHANNEL } from "@shared/ipc/contract.js";
import { claudeCodeInfo, connectClaudeCode, disconnectClaudeCode } from "@main/claude-code/claude-code-link.js";

/** 설정 창 "Claude Code" 칸 */
export function registerClaudeCodeChannel(): () => void {
  ipcMain.handle(CLAUDE_CODE_CHANNEL.info, () => claudeCodeInfo());
  ipcMain.handle(CLAUDE_CODE_CHANNEL.connect, () => connectClaudeCode());
  ipcMain.handle(CLAUDE_CODE_CHANNEL.disconnect, () => disconnectClaudeCode());
  return () => {
    for (const channel of Object.values(CLAUDE_CODE_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
