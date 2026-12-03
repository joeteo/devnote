import type { AppJobs } from "./app-jobs.js";
import type { OpenedVault, VaultAccess } from "./vault-access.js";

export interface ToolContext {
  readonly vault: VaultAccess;
  readonly jobs: AppJobs;
}

/** 쓰기 도구 하나 = 기록 커밋 하나. 끝나면(실패해도) 모은 기록을 흘려보낸다 */
export async function writing<T>(context: ToolContext, work: (vault: OpenedVault) => Promise<T>): Promise<T> {
  const vault = await context.vault.open();
  try {
    return await work(vault);
  } finally {
    await vault.session.flush();
  }
}

export const NOTE_ID_SCHEMA = { type: "string", description: "노트 ID(n_ 로 시작)" } as const;
export const FOLDER_SCHEMA = { type: "string", description: "폴더 경로. get_tree 에 나오는 경로이고 맨 위는 빈 문자열이다" } as const;
