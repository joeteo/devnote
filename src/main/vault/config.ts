import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

export const CURRENT_SCHEMA_VERSION = 1;

export interface VaultConfig {
  readonly schemaVersion: number;
  readonly createdAt: string;
}

export async function readVaultConfig(layout: VaultLayout): Promise<VaultConfig | null> {
  try {
    const raw = await readFile(toLongPath(layout.configFile), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (null === parsed || "object" !== typeof parsed) return null;

    const record = parsed as Partial<Record<keyof VaultConfig, unknown>>;
    const schemaVersion =
      "number" === typeof record.schemaVersion ? record.schemaVersion : CURRENT_SCHEMA_VERSION;
    const createdAt = "string" === typeof record.createdAt ? record.createdAt : "";
    return { schemaVersion, createdAt };
  } catch {
    return null;
  }
}

export async function writeVaultConfig(
  layout: VaultLayout,
  config: VaultConfig,
): Promise<void> {
  await writeFile(
    toLongPath(layout.configFile),
    `${JSON.stringify(config, null, 2)}\n`,
    "utf8",
  );
}

/** 폴더 구조와 설정 파일을 만든다. 이미 있으면 그대로 둔다. */
export async function ensureVaultStructure(
  layout: VaultLayout,
  now: string,
): Promise<VaultConfig> {
  for (const directory of [layout.root, layout.notes, layout.assets, layout.trash, layout.index]) {
    await mkdir(toLongPath(directory), { recursive: true });
  }

  const existing = await readVaultConfig(layout);
  if (null !== existing) return existing;

  const config: VaultConfig = { schemaVersion: CURRENT_SCHEMA_VERSION, createdAt: now };
  await writeVaultConfig(layout, config);
  return config;
}
