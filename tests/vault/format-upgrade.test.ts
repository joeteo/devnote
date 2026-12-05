import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION, openVault, VaultTooNewError, vaultFormatOf } from "@main/vault/index.js";

describe("Vault 형식 버전", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "devnote-format-"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const writeVersion = (schemaVersion: number) => writeFile(join(root, "vault.json"), JSON.stringify({ schemaVersion, createdAt: "2026-12-01T00:00:00.000Z" }));

  it("지금 형식은 연다", async () => {
    await writeVersion(CURRENT_SCHEMA_VERSION);
    expect(vaultFormatOf(root)).toBe("ok");
    const session = await openVault(root, { watch: false });
    await session.close();
  });

  it("더 새 형식(다른 PC 에서 업데이트한 앱이 쓴 Vault)은 열지 않는다", async () => {
    await writeVersion(CURRENT_SCHEMA_VERSION + 1);
    expect(vaultFormatOf(root)).toBe("too-new");
    await expect(openVault(root, { watch: false })).rejects.toBeInstanceOf(VaultTooNewError);
  });

  it("vault.json 이 없으면 새로 만들 수 있는 폴더로 본다", () => {
    expect(vaultFormatOf(root)).toBe("ok");
  });
});
