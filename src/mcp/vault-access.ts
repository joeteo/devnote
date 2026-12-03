import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { openVault, VAULT_CONFIG_FILE, type TrashItem, type VaultSession } from "@main/vault/index.js";
import { startSearchService, type SearchService } from "@main/search/search-service.js";
import { ToolError } from "./protocol.js";

/**
 * MCP 서버가 쓰는 Vault(설계서 11.4절). 모든 도구가 여기서 받은 세션 하나만 지난다.
 * 고정한 Vault(--vault)가 없으면 앱 설정의 "지금 연 Vault" 를 부를 때마다 읽어 따라간다.
 */

export interface VaultAccessOptions {
  /** --vault 로 고정한 폴더. 없으면 앱 설정을 따른다 */
  readonly pinnedVault: string | null;
  /** 앱의 사용자 데이터 폴더(settings.json 이 있다) */
  readonly userData: string | null;
  readonly trash: TrashItem;
}

export interface OpenedVault {
  readonly root: string;
  readonly session: VaultSession;
  readonly search: SearchService;
}

async function vaultRootOf(options: VaultAccessOptions): Promise<string> {
  const override = process.env["DEVNOTE_VAULT"];
  if (override !== undefined && override !== "") return resolve(override);
  if (options.pinnedVault !== null) return resolve(options.pinnedVault);
  if (options.userData === null) throw new ToolError("DevNote Vault 위치를 모릅니다. DevNote 설정에서 Claude Code 를 다시 연결해 주세요.");
  let chosen: unknown = null;
  try {
    chosen = (JSON.parse(await readFile(join(options.userData, "settings.json"), "utf8")) as Record<string, unknown>)["vaultPath"];
  } catch {
    chosen = null;
  }
  if (typeof chosen !== "string" || chosen.trim() === "") {
    throw new ToolError("DevNote 앱에서 Vault 를 한 번 연 뒤에 다시 시도해 주세요(앱 설정에 Vault 위치가 아직 없습니다).");
  }
  return resolve(chosen);
}

export class VaultAccess {
  private current: OpenedVault | null = null;

  constructor(private readonly options: VaultAccessOptions) {}

  async open(): Promise<OpenedVault> {
    const root = await vaultRootOf(this.options);
    if (this.current?.root === root) return this.current;
    await this.close();
    // 없는 폴더에 Vault 를 새로 만들지 않는다. 앱이 만든 Vault 만 연다
    if (!existsSync(join(root, VAULT_CONFIG_FILE))) throw new ToolError(`DevNote Vault 가 아닙니다: ${root}`);
    const session = await openVault(root, { watch: false, trash: this.options.trash, commitDebounceMs: 0 });
    const search = startSearchService(session.layout);
    session.onChange((paths) => search.notifyChanged(paths));
    this.current = { root, session, search };
    return this.current;
  }

  async close(): Promise<void> {
    const closing = this.current;
    this.current = null;
    if (closing === null) return;
    await closing.search.close();
    await closing.session.close();
  }
}
