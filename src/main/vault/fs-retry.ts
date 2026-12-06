import { rename, rm } from "node:fs/promises";
import { toLongPath } from "./path-guard.js";

/** Windows 에서 다른 프로그램(백신·색인기·git)이 잠깐 파일을 잡고 있으면 이름 바꾸기가 실패한다. */
const TRANSIENT_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const RETRY_DELAYS_MS = [50, 100, 200, 400, 800, 1200];

function isTransient(cause: unknown): boolean {
  return cause instanceof Error && TRANSIENT_CODES.has((cause as NodeJS.ErrnoException).code ?? "");
}

/** 잠깐 잠긴 경우에만 몇 번 다시 시도한다. 그래도 안 되면 마지막 오류를 그대로 던진다. */
export async function renameWithRetry(from: string, to: string): Promise<void> {
  for (const delay of [...RETRY_DELAYS_MS, null]) {
    try {
      await rename(toLongPath(from), toLongPath(to));
      return;
    } catch (cause) {
      if (delay === null || !isTransient(cause)) throw cause;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

/** 폴더를 통째로 지운다. 잠깐 잠긴 파일은 Node 가 몇 번 다시 시도한다(EPERM·EBUSY·ENOTEMPTY). 없으면 그냥 넘어간다. */
export async function removeTreeWithRetry(path: string): Promise<void> {
  await rm(toLongPath(path), { recursive: true, force: true, maxRetries: RETRY_DELAYS_MS.length, retryDelay: RETRY_DELAYS_MS[1] });
}
