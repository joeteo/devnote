import { readFile, writeFile } from "node:fs/promises";
import fs from "node:fs";
import { join } from "node:path";
import git from "isomorphic-git";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

/** 누가 바꿨는지. 커밋 메시지 접두사가 갈린다. */
export type ChangeAuthor = "user" | "ai";

export interface CommitRecord {
  readonly oid: string;
  readonly message: string;
  readonly timestamp: number;
  readonly author: ChangeAuthor;
}

export interface HistoryOptions {
  /** 변경을 모아 한 커밋으로 묶는 시간. */
  readonly debounceMs?: number;
}

export interface VaultHistory {
  /**
   * 저장 직후 호출한다. 디바운스 후 커밋된다.
   * `paths` 는 Vault 루트 기준 상대 경로다. 그 파일만 스테이징하므로
   * 사람이 쓴 변경과 AI 가 쓴 변경이 한 커밋에 섞이지 않는다.
   */
  record(summary: string, author: ChangeAuthor, paths: readonly string[]): void;
  /** 대기 중인 커밋을 즉시 수행한다. 종료 직전에 쓴다. */
  flush(): Promise<void>;
  close(): Promise<void>;
}

const DEFAULT_DEBOUNCE_MS = 2000;
const COMMITTER = { name: "DevNote", email: "devnote@local" } as const;

/** 파생물만 제외한다. 노트와 원본 이미지는 전부 추적한다. */
const GITIGNORE_BODY = [
  "# 재생성 가능한 파생물",
  ".index/",
  "assets/*/composite.png",
  "",
].join("\n");

export async function ensureRepository(layout: VaultLayout): Promise<void> {
  const ignoreFile = join(layout.root, ".gitignore");
  try {
    await readFile(toLongPath(ignoreFile), "utf8");
  } catch {
    await writeFile(toLongPath(ignoreFile), GITIGNORE_BODY, "utf8");
  }

  const alreadyInitialized = await isRepository(layout);
  if (alreadyInitialized) return;
  await git.init({ fs, dir: layout.root, defaultBranch: "main" });
}

async function isRepository(layout: VaultLayout): Promise<boolean> {
  try {
    await git.resolveRef({ fs, dir: layout.root, ref: "HEAD", depth: 1 });
    return true;
  } catch {
    // HEAD 는 있는데 커밋이 없는 상태도 저장소다.
    return fs.existsSync(join(layout.root, ".git", "HEAD"));
  }
}

function messageFor(author: ChangeAuthor, summaries: readonly string[]): string {
  const prefix = "ai" === author ? "AI" : "편집";
  const first = summaries[0] ?? "변경";
  if (1 === summaries.length) return `${prefix}: ${first}`;
  return `${prefix}: ${first} 외 ${summaries.length - 1}건`;
}

export function authorOfMessage(message: string): ChangeAuthor {
  return message.startsWith("AI:") ? "ai" : "user";
}

/** 지정한 경로만 스테이징한다. .gitignore 에 걸린 것은 건너뛴다. */
async function stagePaths(dir: string, paths: readonly string[]): Promise<number> {
  let staged = 0;

  for (const filepath of new Set(paths)) {
    if (await git.isIgnored({ fs, dir, filepath })) continue;

    if (fs.existsSync(join(dir, filepath))) await git.add({ fs, dir, filepath });
    else {
      try {
        await git.remove({ fs, dir, filepath });
      } catch {
        continue;
      }
    }
    staged += 1;
  }
  return staged;
}

export function createHistory(
  layout: VaultLayout,
  options: HistoryOptions = {},
): VaultHistory {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

  let pendingAuthor: ChangeAuthor | null = null;
  let pendingSummaries: string[] = [];
  let pendingPaths: string[] = [];
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> = Promise.resolve();

  interface Batch {
    readonly author: ChangeAuthor;
    readonly summaries: readonly string[];
    readonly paths: readonly string[];
  }

  const takePending = (): Batch | null => {
    if (null === pendingAuthor || 0 === pendingSummaries.length) return null;
    const batch: Batch = {
      author: pendingAuthor,
      summaries: pendingSummaries,
      paths: pendingPaths,
    };
    pendingAuthor = null;
    pendingSummaries = [];
    pendingPaths = [];
    return batch;
  };

  const commitBatch = async (batch: Batch): Promise<void> => {
    const staged = await stagePaths(layout.root, batch.paths);
    if (0 === staged) return;

    await git.commit({
      fs,
      dir: layout.root,
      message: messageFor(batch.author, batch.summaries),
      author: { ...COMMITTER },
      committer: { ...COMMITTER },
    });
  };

  const commitPending = async (): Promise<void> => {
    const batch = takePending();
    if (null !== batch) await commitBatch(batch);
  };

  const schedule = (): void => {
    if (null !== timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      running = running.then(commitPending);
    }, debounceMs);
  };

  const flushNow = async (): Promise<void> => {
    if (null !== timer) {
      clearTimeout(timer);
      timer = null;
    }
    running = running.then(commitPending);
    await running;
  };

  return {
    record(summary: string, author: ChangeAuthor, paths: readonly string[]): void {
      // 사람이 쓴 것과 AI 가 쓴 것을 한 커밋에 섞지 않는다.
      if (null !== pendingAuthor && pendingAuthor !== author) {
        const previous = takePending();
        if (null !== previous) running = running.then(() => commitBatch(previous));
      }

      pendingAuthor = author;
      if (!pendingSummaries.includes(summary)) pendingSummaries.push(summary);
      for (const path of paths) {
        if (!pendingPaths.includes(path)) pendingPaths.push(path);
      }
      schedule();
    },
    flush: flushNow,
    async close(): Promise<void> {
      await flushNow();
    },
  };
}

export async function listCommits(
  layout: VaultLayout,
  limit = 50,
): Promise<readonly CommitRecord[]> {
  try {
    const entries = await git.log({ fs, dir: layout.root, depth: limit });
    return entries.map((entry) => ({
      oid: entry.oid,
      message: entry.commit.message.trim(),
      timestamp: entry.commit.author.timestamp * 1000,
      author: authorOfMessage(entry.commit.message),
    }));
  } catch {
    return [];
  }
}
