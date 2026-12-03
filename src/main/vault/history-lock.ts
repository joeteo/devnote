import { open, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

/**
 * 기록 저장소 잠금. 앱과 MCP 서버(다른 프로세스)가 같은 Vault 에 함께 커밋해도 차례를 지키게 한다.
 * isomorphic-git 은 프로세스 사이 잠금이 없어, 둘이 동시에 색인(index)·브랜치를 쓰면 한쪽 커밋을 잃는다.
 */

/** 잡은 프로세스가 죽어 남은 잠금으로 보는 나이. 커밋 하나는 이보다 훨씬 짧다 */
const STALE_MS = 30_000;
/** 기다리는 한도. 넘으면 커밋을 포기하고 오류를 낸다(파일은 이미 저장되어 있다) */
const WAIT_MS = 20_000;
const RETRY_MS = 40;

const lockFile = (layout: VaultLayout): string => join(layout.history, "..", "history.lock");

async function acquire(file: string): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    try {
      const handle = await open(file, "wx");
      await handle.writeFile(`${process.pid} ${new Date().toISOString()}`);
      await handle.close();
      return;
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
    }
    const age = await stat(file).then((info) => Date.now() - info.mtimeMs, () => 0);
    if (age > STALE_MS) await rm(file, { force: true });
    else if (Date.now() > deadline) throw new Error("기록 저장소를 다른 프로그램이 쓰고 있어 기다리다 그만두었다");
    else await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

export async function withHistoryLock<T>(layout: VaultLayout, work: () => Promise<T>): Promise<T> {
  const file = toLongPath(lockFile(layout));
  await acquire(file);
  try {
    return await work();
  } finally {
    await rm(file, { force: true });
  }
}
