import type { AppJobs } from "./app-jobs.js";
import type { OpenedVault, VaultAccess } from "./vault-access.js";

export interface ToolContext {
  readonly vault: VaultAccess;
  readonly jobs: AppJobs;
}

/** 쓰기 도구. 끝나면(실패해도) 남기지 않은 버전을 흘려보낸다 */
export async function writing<T>(context: ToolContext, work: (vault: OpenedVault) => Promise<T>): Promise<T> {
  const vault = await context.vault.open();
  try {
    return await work(vault);
  } finally {
    await vault.session.flush();
  }
}

export const NOTE_ID_SCHEMA = { type: "string", description: "Note ID (starts with n_)" } as const;
export const FOLDER_SCHEMA = { type: "string", description: "Folder path as shown by get_tree (a pasted \"… (DevNote folder)\" works too). The top level is an empty string." } as const;
