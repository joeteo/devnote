import { describe, expect, it } from "vitest";
import { mcpLaunch, mcpServersJson } from "@main/ai-tools/mcp-launch.js";
import { claudeDesktopConfigFile, codexConfigFile, type Place } from "@main/ai-tools/tools.js";

const windows: Place = { platform: "win32", env: { APPDATA: "C:\\Users\\me\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" }, home: "C:\\Users\\me" };
const mac: Place = { platform: "darwin", env: {}, home: "/Users/me" };
const linux: Place = { platform: "linux", env: {}, home: "/home/me" };

describe("AI 도구 설정 파일 위치", () => {
  it("Claude Desktop: 세 OS 와 Microsoft Store 판", () => {
    expect(claudeDesktopConfigFile(windows, null)).toBe("C:\\Users\\me\\AppData\\Roaming\\Claude\\claude_desktop_config.json");
    expect(claudeDesktopConfigFile(windows, "Claude_pzs8sxrjxfjjc")).toBe(
      "C:\\Users\\me\\AppData\\Local\\Packages\\Claude_pzs8sxrjxfjjc\\LocalCache\\Roaming\\Claude\\claude_desktop_config.json",
    );
    expect(claudeDesktopConfigFile(mac, null)).toBe("/Users/me/Library/Application Support/Claude/claude_desktop_config.json");
    expect(claudeDesktopConfigFile(linux, null)).toBe("/home/me/.config/Claude/claude_desktop_config.json");
  });

  it("Codex: CODEX_HOME 이 있으면 그 폴더, 없으면 ~/.codex", () => {
    expect(codexConfigFile(windows)).toBe("C:\\Users\\me\\.codex\\config.toml");
    expect(codexConfigFile(mac)).toBe("/Users/me/.codex/config.toml");
    expect(codexConfigFile({ ...linux, env: { CODEX_HOME: "/srv/codex" } })).toBe("/srv/codex/config.toml");
  });
});

describe("복사용 연결 설정", () => {
  it("mcpServers 로 감싼 JSON 객체이고, 앱 실행 파일을 Node 모드로 띄운다", () => {
    const launch = mcpLaunch({ execPath: "/Applications/DevNote.app/Contents/MacOS/DevNote", appPath: "/Applications/DevNote.app/Contents/Resources/app.asar", userData: "/Users/me/Library/Application Support/DevNote" });
    const config = JSON.parse(mcpServersJson(launch)) as { mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }> };
    expect(Object.keys(config)).toEqual(["mcpServers"]);
    expect(config.mcpServers["devnote"]?.command).toBe(launch.command);
    expect(config.mcpServers["devnote"]?.args.slice(1)).toEqual(["--user-data", "/Users/me/Library/Application Support/DevNote"]);
    expect(config.mcpServers["devnote"]?.args[0]).toMatch(/mcp\.js$/);
    expect(config.mcpServers["devnote"]?.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
  });
});
