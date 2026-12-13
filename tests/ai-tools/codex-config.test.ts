import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";
import { codexSection, codexServerIn, tomlString, withCodexServer } from "@main/ai-tools/codex-config.js";
import type { McpLaunch } from "@main/ai-tools/mcp-launch.js";

const FILE = "config.toml";
const LAUNCH: McpLaunch = {
  command: "C:\\Program Files\\DevNote\\DevNote.exe",
  args: ["C:\\Program Files\\DevNote\\resources\\app.asar\\out\\main\\mcp.js", "--user-data", "C:\\Users\\me\\AppData\\Roaming\\DevNote"],
  env: { ELECTRON_RUN_AS_NODE: "1" },
};
const ENTRY = { command: LAUNCH.command, args: [...LAUNCH.args], env: { ...LAUNCH.env } };

describe("Codex 설정", () => {
  it("Windows 경로는 리터럴 문자열로, 작은따옴표가 든 경로는 이스케이프한 기본 문자열로 쓴다", () => {
    expect(tomlString("C:\\a b\\x.exe")).toBe("'C:\\a b\\x.exe'");
    expect(tomlString("/Applications/DevNote.app")).toBe('"/Applications/DevNote.app"');
    expect(tomlString("C:\\Users\\O'Neil")).toBe('"C:\\\\Users\\\\O\'Neil"');
    for (const value of ["C:\\a b\\x.exe", "C:\\Users\\O'Neil", 'say "hi"']) expect(parse(`v = ${tomlString(value)}`)["v"]).toBe(value);
    expect(parse(codexSection(LAUNCH))).toEqual({ mcp_servers: { devnote: ENTRY } });
  });

  it("새 파일에는 구역만 쓴다", () => {
    const text = withCodexServer("", LAUNCH, FILE);
    expect(text).toBe(`${codexSection(LAUNCH)}\n`);
    expect(codexServerIn(text, FILE)).toEqual(ENTRY);
  });

  it("없으면 끝에 붙이고, 있으면 그 자리에서 바꾸고, 빼면 구역만 사라진다. 다른 표와 주석은 그대로다", () => {
    const before = [
      "# 내 설정",
      'model = "gpt-5"',
      "",
      "[mcp_servers.files]",
      'command = "npx"',
      'args = ["-y", "server-files"]',
      "",
      "# 프로필",
      "[profiles.fast]",
      'model = "gpt-5-mini"',
      "",
    ].join("\n");
    const added = withCodexServer(before, LAUNCH, FILE);
    expect(added.startsWith(before)).toBe(true);
    expect(added).toBe(`${before}\n${codexSection(LAUNCH)}\n`);
    expect(codexServerIn(added, FILE)).toEqual(ENTRY);

    const moved: McpLaunch = { ...LAUNCH, command: "D:\\DevNote\\DevNote.exe" };
    const rewritten = withCodexServer(added, moved, FILE);
    expect(codexServerIn(rewritten, FILE)).toEqual({ ...ENTRY, command: moved.command });
    expect(rewritten.match(/\[mcp_servers\.devnote\]/g)).toHaveLength(1);

    expect(withCodexServer(rewritten, undefined, FILE)).toBe(before);
  });

  it("가운데 있는 구역은 하위 표까지 그 자리에서 바꾸거나 지우고, 다음 표 앞의 주석은 남긴다", () => {
    const before = [
      'model = "gpt-5"',
      "",
      "[mcp_servers.devnote]",
      "command = 'old.exe'",
      "",
      "[mcp_servers.devnote.env]",
      'OLD = "1"',
      "",
      "# 파일 서버",
      "[mcp_servers.files]",
      'command = "npx"',
      "",
    ].join("\n");
    const replaced = withCodexServer(before, LAUNCH, FILE);
    expect(replaced).toBe(['model = "gpt-5"', "", codexSection(LAUNCH), "", "# 파일 서버", "[mcp_servers.files]", 'command = "npx"', ""].join("\n"));
    expect(withCodexServer(before, undefined, FILE)).toBe(['model = "gpt-5"', "", "# 파일 서버", "[mcp_servers.files]", 'command = "npx"', ""].join("\n"));
  });

  it("여러 줄 문자열 안의 머리글 같은 줄은 머리글로 보지 않는다. CRLF 는 CRLF 로 쓴다", () => {
    const before = ['instructions = """', "[mcp_servers.devnote]", '"""', "", "[mcp_servers.devnote]", "command = 'old.exe'", ""].join("\r\n");
    const replaced = withCodexServer(before, LAUNCH, FILE);
    expect(parse(replaced)["instructions"]).toBe("[mcp_servers.devnote]\r\n");
    expect(codexServerIn(replaced, FILE)).toEqual(ENTRY);
    expect(replaced.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("devnote 가 점 키나 인라인 표로 적혀 있으면 고치지 않는다. TOML 이 아니면 거부한다", () => {
    expect(() => withCodexServer('mcp_servers.devnote.command = "x"\n', LAUNCH, FILE)).toThrow(FILE);
    expect(() => withCodexServer('[mcp_servers]\ndevnote = { command = "x" }\n', LAUNCH, FILE)).toThrow(FILE);
    expect(() => withCodexServer("[mcp_servers.devnote\n", LAUNCH, FILE)).toThrow(FILE);
    expect(() => codexServerIn("= 깨진", FILE)).toThrow(FILE);
  });
});
