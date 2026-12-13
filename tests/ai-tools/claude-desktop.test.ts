import { parse } from "jsonc-parser";
import { describe, expect, it } from "vitest";
import { desktopServerIn, withDesktopServer } from "@main/ai-tools/claude-desktop.js";

const FILE = "claude_desktop_config.json";
const ENTRY = { command: "C:\\Program Files\\DevNote\\DevNote.exe", args: ["mcp.js", "--user-data", "C:\\Users\\me\\DevNote"], env: { ELECTRON_RUN_AS_NODE: "1" } };

describe("Claude Desktop 설정", () => {
  it("빈 파일·없는 파일이면 mcpServers 를 만들어 넣는다", () => {
    const text = withDesktopServer("", ENTRY, FILE);
    expect(JSON.parse(text)).toEqual({ mcpServers: { devnote: ENTRY } });
    expect(desktopServerIn(text, FILE)).toEqual(ENTRY);
    expect(text.endsWith("\n")).toBe(true);
  });

  it("다른 서버·다른 설정·주석·들여쓰기를 그대로 두고 devnote 만 넣고 다시 쓰고 뺀다", () => {
    const before = [
      "{",
      "    // 내 서버",
      '    "mcpServers": {',
      '        "files": { "command": "npx", "args": ["-y", "server-files"] }',
      "    },",
      '    "globalShortcut": "Ctrl+Space"',
      "}",
      "",
    ].join("\n");
    const added = withDesktopServer(before, ENTRY, FILE);
    expect(added).toContain("// 내 서버");
    expect(added).toContain('        "files": { "command": "npx", "args": ["-y", "server-files"] }');
    expect(added).toMatch(/\n {8}"devnote": \{\n {12}"command"/);
    expect(parse(added)).toEqual({ mcpServers: { files: { command: "npx", args: ["-y", "server-files"] }, devnote: ENTRY }, globalShortcut: "Ctrl+Space" });

    const moved = { ...ENTRY, command: "D:\\DevNote\\DevNote.exe" };
    const rewritten = withDesktopServer(added, moved, FILE);
    expect(desktopServerIn(rewritten, FILE)).toEqual(moved);
    expect(rewritten.match(/"devnote"/g)).toHaveLength(1);

    const removed = withDesktopServer(rewritten, undefined, FILE);
    expect(desktopServerIn(removed, FILE)).toBeUndefined();
    expect(parse(removed)).toEqual({ mcpServers: { files: { command: "npx", args: ["-y", "server-files"] } }, globalShortcut: "Ctrl+Space" });
    expect(removed).toContain("// 내 서버");
  });

  it("CRLF 파일은 CRLF 로 고친다", () => {
    const added = withDesktopServer('{\r\n  "mcpServers": {}\r\n}\r\n', ENTRY, FILE);
    expect(added.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("JSON 으로 읽히지 않거나 mcpServers 가 객체가 아니면 고치지 않고 파일 경로와 함께 거부한다", () => {
    expect(() => withDesktopServer("{ 깨진", ENTRY, FILE)).toThrow(FILE);
    expect(() => withDesktopServer("[]", ENTRY, FILE)).toThrow(FILE);
    expect(() => withDesktopServer('{ "mcpServers": [] }', ENTRY, FILE)).toThrow(FILE);
    expect(() => desktopServerIn('{ "mcpServers": "x" }', FILE)).toThrow(FILE);
  });
});
