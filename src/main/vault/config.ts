import { mkdir, readFile, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_APPEARANCE, normalizeAppearance, type VaultAppearance } from "@shared/app-settings.js";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

export const CURRENT_SCHEMA_VERSION = 1;

export interface VaultConfig {
  readonly schemaVersion: number;
  readonly createdAt: string;
  /** 본문 글꼴·크기. Vault 를 다른 PC 로 옮겨도 같은 모습이다. */
  readonly appearance: VaultAppearance;
  /** 즐겨찾기 노트 ID. 목록 순서대로 */
  readonly favorites: readonly string[];
}

export async function readVaultConfig(layout: VaultLayout): Promise<VaultConfig | null> {
  try {
    const raw = await readFile(toLongPath(layout.configFile), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return null;

    const record = parsed as Partial<Record<keyof VaultConfig, unknown>>;
    const schemaVersion =
      typeof record.schemaVersion === "number" ? record.schemaVersion : CURRENT_SCHEMA_VERSION;
    const createdAt = typeof record.createdAt === "string" ? record.createdAt : "";
    return { schemaVersion, createdAt, appearance: normalizeAppearance(record.appearance), favorites: normalizeFavorites(record.favorites) };
  } catch {
    return null;
  }
}

/** 문자열 ID 만, 겹치지 않게 처음 나온 순서로 */
export function normalizeFavorites(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && id !== ""))];
}

/** 쓴 내용을 돌려준다. 워처가 자기 쓰기를 가린다. */
export async function writeVaultConfig(
  layout: VaultLayout,
  config: VaultConfig,
): Promise<string> {
  const content = `${JSON.stringify(config, null, 2)}\n`;
  await writeFile(toLongPath(layout.configFile), content, "utf8");
  return content;
}

/** 폴더 구조와 설정 파일을 만든다. 이미 있으면 그대로 둔다. */
export async function ensureVaultStructure(
  layout: VaultLayout,
  now: string,
): Promise<VaultConfig> {
  for (const directory of [layout.root, layout.notes, layout.assets]) {
    await mkdir(toLongPath(directory), { recursive: true });
  }
  // 예전 Vault 가 만들어 둔 빈 색인 폴더. 색인은 .devnote 로 옮겼다. 비어 있을 때만 지워진다
  await rmdir(toLongPath(join(layout.root, ".index"))).catch(() => undefined);

  const existing = await readVaultConfig(layout);
  if (existing !== null) return existing;

  const config: VaultConfig = { schemaVersion: CURRENT_SCHEMA_VERSION, createdAt: now, appearance: DEFAULT_APPEARANCE, favorites: [] };
  await writeVaultConfig(layout, config);
  return config;
}
