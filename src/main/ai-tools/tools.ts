import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import type { AiToolId } from "@shared/ai-tools.js";
import type { AiToolCommands, AiToolManual } from "@shared/ipc/contract.js";
import { claudeCommands, claudeCodeConnected, claudeCodeInstalled, connectClaudeCode, disconnectClaudeCode } from "./claude-code.js";
import { desktopServerIn, withDesktopServer } from "./claude-desktop.js";
import { findCli } from "./cli.js";
import { codexCommands } from "./codex-cli.js";
import { codexSection, codexServerIn, withCodexServer } from "./codex-config.js";
import { readTextIfExists, writeTextAtomic } from "./config-file.js";
import { mcpServerEntry, mcpServersJson, type McpLaunch } from "./mcp-launch.js";
import { aiToolsText } from "./messages/index.js";

/** [연결]로 등록하는 AI 도구들(설계서 11.7절): 설치됨 판단·설정 파일 위치·등록. Electron 없이 돈다(제거 때 정리에서도 쓴다) */

/** 경로를 정하는 환경. 단위 시험이 OS 마다 넘긴다 */
export interface Place {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
}

export function currentPlace(): Place {
  return { platform: process.platform, env: process.env, home: homedir() };
}

export const pathOf = (place: Place): typeof posix => (place.platform === "win32" ? win32 : posix);

/**
 * Claude Desktop 설정 파일. storePackage: Microsoft Store 판의 패키지 폴더 이름(%LOCALAPPDATA%\Packages\Claude_*), 없으면 null.
 * DEVNOTE_CLAUDE_DESKTOP_DIR 은 시험이 설정 폴더를 정할 때 쓴다
 */
export function claudeDesktopConfigFile(place: Place, storePackage: string | null): string {
  const path = pathOf(place);
  const file = "claude_desktop_config.json";
  const override = place.env["DEVNOTE_CLAUDE_DESKTOP_DIR"];
  if (override !== undefined && override !== "") return path.join(override, file);
  if (place.platform === "win32") {
    if (storePackage !== null) return path.join(place.env["LOCALAPPDATA"] ?? "", "Packages", storePackage, "LocalCache", "Roaming", "Claude", file);
    return path.join(place.env["APPDATA"] ?? path.join(place.home, "AppData", "Roaming"), "Claude", file);
  }
  if (place.platform === "darwin") return path.join(place.home, "Library", "Application Support", "Claude", file);
  return path.join(place.home, ".config", "Claude", file);
}

/** Codex 설정 파일. CODEX_HOME 이 있으면 그 폴더, 없으면 ~/.codex */
export function codexConfigFile(place: Place): string {
  const path = pathOf(place);
  const home = place.env["CODEX_HOME"];
  return path.join(home !== undefined && home !== "" ? home : path.join(place.home, ".codex"), "config.toml");
}

/** Microsoft Store 판 Claude Desktop 의 패키지 폴더 이름. Windows 가 아니거나 없으면 null */
function findStorePackage(place: Place): string | null {
  const local = place.env["LOCALAPPDATA"];
  if (place.platform !== "win32" || local === undefined) return null;
  try {
    return readdirSync(win32.join(local, "Packages")).find((name) => name.startsWith("Claude_")) ?? null;
  } catch {
    return null;
  }
}

export interface AiToolLink {
  installed(): Promise<boolean>;
  connected(): Promise<boolean>;
  /** 등록한다. 이미 있으면 지금 앱 위치로 다시 쓴다 */
  connect(launch: McpLaunch): Promise<void>;
  /** 등록을 지운다. 등록이 없으면 아무것도 하지 않는다 */
  disconnect(): Promise<void>;
  /** 설정 파일. CLI 로만 등록하는 도구는 null */
  readonly configFile: string | null;
  /** [직접 하기]에 보일 명령과 설정 */
  manual(launch: McpLaunch): AiToolManual;
}

const claudeCode: AiToolLink = {
  installed: () => Promise.resolve(claudeCodeInstalled()),
  connected: claudeCodeConnected,
  connect: connectClaudeCode,
  disconnect: disconnectClaudeCode,
  configFile: null,
  manual: (launch) => ({ commands: claudeCommands(launch) }),
};

/** 설정 파일 하나를 고쳐 등록하는 도구. read: 등록된 항목, write: 항목을 넣은(undefined 면 뺀) 글 */
function fileLink(options: {
  readonly name: string;
  readonly file: string;
  readonly installed: () => boolean;
  readonly read: (text: string, file: string) => unknown;
  readonly write: (text: string, launch: McpLaunch | undefined, file: string) => string;
  readonly fileText: (launch: McpLaunch) => string;
  readonly commands?: (launch: McpLaunch) => AiToolCommands;
}): AiToolLink {
  const { name, file, read, write } = options;
  const entryIn = async (): Promise<unknown> => {
    const text = await readTextIfExists(file);
    return text === null ? undefined : read(text, file);
  };
  return {
    installed: () => Promise.resolve(options.installed()),
    connected: async () => (await entryIn().catch(() => undefined)) !== undefined,
    connect: async (launch) => {
      if (!options.installed()) throw new Error(aiToolsText().notInstalled(name));
      await writeTextAtomic(file, write((await readTextIfExists(file)) ?? "", launch, file));
    },
    disconnect: async () => {
      const text = await readTextIfExists(file);
      if (text === null || read(text, file) === undefined) return;
      await writeTextAtomic(file, write(text, undefined, file));
    },
    configFile: file,
    manual: (launch) => ({ ...(options.commands === undefined ? {} : { commands: options.commands(launch) }), file: { path: file, text: options.fileText(launch) } }),
  };
}

export function aiToolLink(id: AiToolId, place: Place = currentPlace()): AiToolLink {
  switch (id) {
    case "claude-code":
      return claudeCode;
    case "claude-desktop": {
      const file = claudeDesktopConfigFile(place, findStorePackage(place));
      return fileLink({
        name: "Claude Desktop",
        file,
        installed: () => existsSync(pathOf(place).dirname(file)),
        read: desktopServerIn,
        write: (text, launch, target) => withDesktopServer(text, launch === undefined ? undefined : mcpServerEntry(launch), target),
        fileText: mcpServersJson,
      });
    }
    case "codex": {
      const file = codexConfigFile(place);
      return fileLink({
        name: "Codex",
        file,
        installed: () => existsSync(pathOf(place).dirname(file)) || findCli("codex") !== null,
        read: codexServerIn,
        write: withCodexServer,
        fileText: codexSection,
        commands: codexCommands,
      });
    }
  }
}
