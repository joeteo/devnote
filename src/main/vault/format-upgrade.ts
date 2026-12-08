import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CURRENT_SCHEMA_VERSION, writeVaultConfig, type VaultConfig } from "./config.js";
import type { VaultLayout } from "./layout.js";
import { vaultText } from "./messages/index.js";

/**
 * Vault 형식 버전(vault.json 의 schemaVersion)을 앱과 맞춘다(설계서 13절).
 * - 옛 형식: 아래 단계를 차례로 돌려 지금 형식으로 바꾼다. 형식이 바뀌는 판에서 단계를 하나씩 더한다.
 *   단계는 바꾸기 전 노트를 버전 기록에 남겨 되돌릴 수 있게 한다
 *
 * 단계를 더하기 전에: 요소를 더하기만 하는 변경은 단계가 필요 없다. 표기가 바뀌면 먼저 옛 표기도 읽고
 * 저장할 때 새 표기로 쓰는 방법을 쓴다. 노트마다 바뀌고 저장 전 내용은 버전 기록에 남는다.
 * 그럴 수 없을 때만 여기 단계를 더하고, Vault 전체를 한꺼번에 고쳐 쓰므로 바꾸기 전에 사용자에게 알리고 Vault 를 통째로 백업한다
 * - 새 형식(다른 PC 에서 업데이트한 앱이 쓴 Vault): 열지 않는다. 옛 앱이 새 형식을 고쳐 쓰면 노트가 망가진다
 */
interface FormatUpgrade {
  /** 이 형식을 다음 형식으로 바꾼다 */
  readonly from: number;
  run(layout: VaultLayout): Promise<void>;
}

const UPGRADES: readonly FormatUpgrade[] = [];

export class VaultTooNewError extends Error {
  constructor(readonly root: string) {
    super(vaultText().vaultTooNew);
  }
}

/** 열기 전에 본다. vault.json 이 없거나 읽지 못하면 "ok"(새로 만들거나 기본값으로 연다) */
export function vaultFormatOf(root: string): "ok" | "too-new" {
  try {
    const version = (JSON.parse(readFileSync(join(root, "vault.json"), "utf8")) as Record<string, unknown>)["schemaVersion"];
    return typeof version === "number" && version > CURRENT_SCHEMA_VERSION ? "too-new" : "ok";
  } catch {
    return "ok";
  }
}

export async function upgradeVaultFormat(layout: VaultLayout, config: VaultConfig): Promise<VaultConfig> {
  if (config.schemaVersion > CURRENT_SCHEMA_VERSION) throw new VaultTooNewError(layout.root);
  let current = config;
  while (current.schemaVersion < CURRENT_SCHEMA_VERSION) {
    const step = UPGRADES.find((upgrade) => upgrade.from === current.schemaVersion);
    if (step === undefined) throw new Error(vaultText().missingUpgradeStep(current.schemaVersion));
    await step.run(layout);
    current = { ...current, schemaVersion: current.schemaVersion + 1 };
    await writeVaultConfig(layout, current);
  }
  return current;
}
