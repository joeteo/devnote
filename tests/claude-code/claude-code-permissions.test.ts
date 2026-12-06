import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { allowRuleOf, hasAllowRule, isAutoApproved, setAutoApproved, withAllowRule } from "@main/claude-code/claude-code-permissions.js";

const RULE = allowRuleOf("devnote");

describe("Claude Code 허용 규칙", () => {
  it("규칙만 넣고 빼며, 다른 키와 다른 규칙은 그대로 둔다", () => {
    const before = { model: "opus", permissions: { allow: ["Bash(npm test)"], deny: ["Read(.env)"] }, hooks: { Stop: [] } };
    const added = withAllowRule(before, RULE, true);
    expect(added).toEqual({ model: "opus", permissions: { allow: ["Bash(npm test)", RULE], deny: ["Read(.env)"] }, hooks: { Stop: [] } });
    expect(withAllowRule(added, RULE, true)).toEqual(added);
    expect(withAllowRule(added, RULE, false)).toEqual(before);
    expect(hasAllowRule(added, RULE)).toBe(true);
    expect(hasAllowRule(before, RULE)).toBe(false);
  });

  it("permissions 가 없으면 만들고, 형식이 다르면 고치지 않고 거부한다", () => {
    expect(withAllowRule({}, RULE, true)).toEqual({ permissions: { allow: [RULE] } });
    expect(() => withAllowRule([], RULE, true)).toThrow();
    expect(() => withAllowRule({ permissions: { allow: "x" } }, RULE, true)).toThrow();
  });
});

describe("Claude Code 설정 파일", () => {
  let folder = "";
  const previous = process.env["CLAUDE_CONFIG_DIR"];
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "devnote-claude-"));
    process.env["CLAUDE_CONFIG_DIR"] = folder;
  });
  afterEach(async () => {
    if (previous === undefined) delete process.env["CLAUDE_CONFIG_DIR"];
    else process.env["CLAUDE_CONFIG_DIR"] = previous;
    await rm(folder, { recursive: true, force: true });
  });

  it("파일이 없으면 만들어 넣고, 빼면 규칙만 사라진다", async () => {
    expect(await isAutoApproved("devnote")).toBe(false);
    await setAutoApproved("devnote", true);
    expect(JSON.parse(await readFile(join(folder, "settings.json"), "utf8"))).toEqual({ permissions: { allow: [RULE] } });
    expect(await isAutoApproved("devnote")).toBe(true);
    await setAutoApproved("devnote", false);
    expect(JSON.parse(await readFile(join(folder, "settings.json"), "utf8"))).toEqual({ permissions: { allow: [] } });
  });

  it("있는 설정은 보존하고, JSON 이 아닌 파일은 덮어쓰지 않는다", async () => {
    const file = join(folder, "settings.json");
    await writeFile(file, JSON.stringify({ theme: "dark", permissions: { allow: ["WebSearch"] } }), "utf8");
    await setAutoApproved("devnote", true);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ theme: "dark", permissions: { allow: ["WebSearch", RULE] } });

    await writeFile(file, "{ 깨진", "utf8");
    await expect(setAutoApproved("devnote", true)).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe("{ 깨진");
  });
});
