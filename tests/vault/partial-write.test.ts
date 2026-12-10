import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSettledFile } from "@main/vault/partial-write.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "devnote-partial-write-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("readSettledFile", () => {
  it("방금 비워진 파일은 다시 쓰일 때까지 기다려 읽는다", async () => {
    const file = join(folder, "노트.html");
    await writeFile(file, "", "utf8");
    setTimeout(() => void writeFile(file, "다시 쓴 글", "utf8"), 300);
    expect(await readSettledFile(file)).toBe("다시 쓴 글");
  });

  it("오래 비어 있는 파일은 기다리지 않고 빈 내용을 준다", async () => {
    const file = join(folder, "빈.html");
    await writeFile(file, "", "utf8");
    const old = new Date(Date.now() - 60_000);
    await utimes(file, old, old);
    const started = Date.now();
    expect(await readSettledFile(file)).toBe("");
    expect(Date.now() - started).toBeLessThan(500);
  });
});
