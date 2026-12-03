import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import fs from "node:fs";
import { join } from "node:path";
import git from "isomorphic-git";
import type { VaultLayout } from "./layout.js";
import { renameWithRetry } from "./fs-retry.js";
import { toLongPath } from "./path-guard.js";
import { withHistoryLock } from "./history-lock.js";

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

/** 파생물만 제외한다. 노트와 원본 이미지는 전부 추적한다. 기록 폴더의 info/exclude 에 둔다. */
const EXCLUDE_BODY = [
  "# 재생성 가능한 파생물(검색 색인은 .devnote 안에 있다)",
  ".devnote/",
  "assets/*/composite.png",
  "",
].join("\n");

/** 예전 Vault 가 루트에 만들던 .gitignore 의 내용. 이것과 같을 때만 앱이 만든 것으로 보고 지운다. */
const LEGACY_GITIGNORE = ["# 재생성 가능한 파생물", ".index/", "assets/*/composite.png", ""].join("\n");

/** 기록 폴더의 위치. `.git` 이 아니라서 TortoiseGit·VS Code 가 Vault 를 저장소로 보지 않는다(설계서 7절). */
const repository = (layout: VaultLayout) => ({ fs, dir: layout.root, gitdir: layout.history });

/** 예전 Vault 는 기록이 루트의 .git 에 있다. 기록 폴더로 옮기고, 앱이 만든 .gitignore 는 지운다. */
async function moveLegacyRepository(layout: VaultLayout): Promise<void> {
  const legacy = join(layout.root, ".git");
  if (!fs.existsSync(toLongPath(legacy)) || fs.existsSync(toLongPath(layout.history))) return;
  await mkdir(toLongPath(join(layout.history, "..")), { recursive: true });
  await renameWithRetry(legacy, layout.history);
  const ignoreFile = join(layout.root, ".gitignore");
  try {
    if ((await readFile(toLongPath(ignoreFile), "utf8")) === LEGACY_GITIGNORE) await rm(toLongPath(ignoreFile));
  } catch {
    // 없으면 그만이다
  }
}

export async function ensureRepository(layout: VaultLayout): Promise<void> {
  await moveLegacyRepository(layout);
  if (!(await isRepository(layout))) await git.init({ ...repository(layout), defaultBranch: "main" });
  const excludeFile = join(layout.history, "info", "exclude");
  await mkdir(toLongPath(join(layout.history, "info")), { recursive: true });
  try {
    if ((await readFile(toLongPath(excludeFile), "utf8")) === EXCLUDE_BODY) return;
  } catch {
    // 새로 쓴다
  }
  await writeFile(toLongPath(excludeFile), EXCLUDE_BODY, "utf8");
}

async function isRepository(layout: VaultLayout): Promise<boolean> {
  try {
    await git.resolveRef({ ...repository(layout), ref: "HEAD", depth: 1 });
    return true;
  } catch {
    // HEAD 는 있는데 커밋이 없는 상태도 저장소다.
    return fs.existsSync(join(layout.history, "HEAD"));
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

/** 지정한 경로만 스테이징한다. 제외 규칙에 걸린 것은 건너뛴다. */
async function stagePaths(layout: VaultLayout, paths: readonly string[]): Promise<number> {
  const target = repository(layout);
  let staged = 0;

  for (const filepath of new Set(paths)) {
    if (await git.isIgnored({ ...target, filepath })) continue;

    // 있는지 본 뒤 add 하기 전에 이름 바꾸기·옮기기로 사라질 수 있다. add 가 실패하면 지워진 것으로 다룬다
    const added = fs.existsSync(join(layout.root, filepath)) && (await git.add({ ...target, filepath }).then(() => true, () => false));
    if (!added) {
      try {
        await git.remove({ ...target, filepath });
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

  // 스테이징과 커밋을 한 덩어리로 잠근다. 다른 프로세스(앱·MCP)가 그 사이에 색인을 바꾸지 못하게
  const commitBatch = (batch: Batch): Promise<void> =>
    withHistoryLock(layout, async () => {
      const staged = await stagePaths(layout, batch.paths);
      if (0 === staged) return;

      await git.commit({
        ...repository(layout),
        message: messageFor(batch.author, batch.summaries),
        author: { ...COMMITTER },
        committer: { ...COMMITTER },
      });
    });

  const commitPending = async (): Promise<void> => {
    const batch = takePending();
    if (null !== batch) await commitBatch(batch);
  };

  const schedule = (): void => {
    if (null !== timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      running = running.catch(() => undefined).then(commitPending);
    }, debounceMs);
  };

  const flushNow = async (): Promise<void> => {
    if (null !== timer) {
      clearTimeout(timer);
      timer = null;
    }
    running = running.catch(() => undefined).then(commitPending);
    await running;
  };

  return {
    record(summary: string, author: ChangeAuthor, paths: readonly string[]): void {
      // 사람이 쓴 것과 AI 가 쓴 것을 한 커밋에 섞지 않는다.
      if (null !== pendingAuthor && pendingAuthor !== author) {
        const previous = takePending();
        if (null !== previous) running = running.catch(() => undefined).then(() => commitBatch(previous));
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
    const entries = await git.log({ ...repository(layout), depth: limit });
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
