import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALLOW_RULE, hasAllowRule, removeAllowRule, withoutAllowRule } from "@main/ai-tools/claude-code.js";

const RULE = ALLOW_RULE;

describe("Claude Code 허용 규칙 정리", () => {
  it("규칙만 빼며, 다른 키와 다른 규칙은 그대로 둔다", () => {
    const before = { model: "opus", permissions: { allow: ["Bash(npm test)", RULE], deny: ["Read(.env)"] }, hooks: { Stop: [] } };
    const removed = withoutAllowRule(before, RULE);
    expect(removed).toEqual({ model: "opus", permissions: { allow: ["Bash(npm test)"], deny: ["Read(.env)"] }, hooks: { Stop: [] } });
    expect(withoutAllowRule(removed, RULE)).toEqual(removed);
    expect(hasAllowRule(before, RULE)).toBe(true);
    expect(hasAllowRule(removed, RULE)).toBe(false);
  });

  it("형식이 다르면 고치지 않고 거부한다", () => {
    expect(() => withoutAllowRule([], RULE)).toThrow();
    expect(() => withoutAllowRule({ permissions: { allow: "x" } }, RULE)).toThrow();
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

  it("규칙이 없으면 파일을 만들지도 건드리지도 않는다", async () => {
    await removeAllowRule();
    await expect(readFile(join(folder, "settings.json"), "utf8")).rejects.toThrow();
    const file = join(folder, "settings.json");
    await writeFile(file, '{"theme":"dark"}', "utf8");
    await removeAllowRule();
    expect(await readFile(file, "utf8")).toBe('{"theme":"dark"}');
  });

  it("있는 설정은 보존하고 규칙만 빼며, JSON 이 아닌 파일은 덮어쓰지 않는다", async () => {
    const file = join(folder, "settings.json");
    await writeFile(file, JSON.stringify({ theme: "dark", permissions: { allow: ["WebSearch", RULE] } }), "utf8");
    await removeAllowRule();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ theme: "dark", permissions: { allow: ["WebSearch"] } });

    await writeFile(file, "{ 깨진", "utf8");
    await expect(removeAllowRule()).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe("{ 깨진");
  });
});
