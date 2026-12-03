import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createHistory,
  createNote,
  ensureCategory,
  ensureRepository,
  layoutOf,
  listCommits,
  type VaultLayout,
} from "@main/vault/index.js";

const NOW = "2026-11-28T10:00:00.000Z";

let root: string;
let layout: VaultLayout;

/** Vault 루트 기준 노트 경로. isomorphic-git 은 `/` 구분자를 쓴다. */
function notePath(categoryPath: string, fileName: string): string {
  return `notes/${categoryPath}/${fileName}`;
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-history-"));
  layout = layoutOf(root);
  await ensureRepository(layout);
  await ensureCategory(layout, "개발환경-구축", "개발환경 구축");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("저장소 초기화", () => {
  it("기록은 .devnote/history 에 두고 Vault 에는 .git 도 .gitignore 도 없다", async () => {
    const exclude = await readFile(join(root, ".devnote", "history", "info", "exclude"), "utf8");
    expect(exclude).toContain(".devnote/");
    expect(exclude).toContain("composite.png");
    expect(existsSync(join(root, ".git"))).toBe(false);
    expect(existsSync(join(root, ".gitignore"))).toBe(false);
  });

  it("루트 .git 에 기록이 있는 예전 Vault 는 기록을 옮기고 이어서 쓴다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "옛 노트", NOW);
    if (!outcome.ok) throw new Error("노트 생성 실패");
    const history = createHistory(layout, { debounceMs: 5 });
    history.record("옛 노트", "user", [notePath("개발환경-구축", outcome.record.fileName)]);
    await history.flush();
    // 예전 배치로 되돌린다
    await rename(join(root, ".devnote", "history"), join(root, ".git"));
    await writeFile(join(root, ".gitignore"), "# 재생성 가능한 파생물\n.index/\nassets/*/composite.png\n", "utf8");

    await ensureRepository(layout);
    expect(existsSync(join(root, ".git"))).toBe(false);
    expect(existsSync(join(root, ".gitignore"))).toBe(false);
    expect((await listCommits(layout))[0]?.message).toBe("편집: 옛 노트");
  });

  it("두 번 불러도 안전하다", async () => {
    await ensureRepository(layout);
    expect(await listCommits(layout)).toEqual([]);
  });
});

describe("자동 커밋", () => {
  it("사람이 쓴 변경은 편집 접두사를 붙인다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "WSL2 세팅", NOW);
    if (!outcome.ok) throw new Error("노트 생성 실패");

    const history = createHistory(layout, { debounceMs: 5 });
    history.record("WSL2 세팅", "user", [notePath("개발환경-구축", outcome.record.fileName)]);
    await history.flush();

    const commits = await listCommits(layout);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.message).toBe("편집: WSL2 세팅");
    expect(commits[0]?.author).toBe("user");
  });

  it("AI 가 쓴 변경은 AI 접두사를 붙인다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "AI 노트", NOW);
    if (!outcome.ok) throw new Error("노트 생성 실패");

    const history = createHistory(layout, { debounceMs: 5 });
    history.record("write_note AI 노트", "ai", [
      notePath("개발환경-구축", outcome.record.fileName),
    ]);
    await history.flush();

    const commits = await listCommits(layout);
    expect(commits[0]?.message).toBe("AI: write_note AI 노트");
    expect(commits[0]?.author).toBe("ai");
  });

  it("여러 건을 한 커밋으로 묶는다", async () => {
    const first = await createNote(layout, "개발환경-구축", "하나", NOW);
    const second = await createNote(layout, "개발환경-구축", "둘", NOW);
    if (!first.outcome.ok || !second.outcome.ok) throw new Error("노트 생성 실패");

    const history = createHistory(layout, { debounceMs: 5 });
    history.record("하나", "user", [notePath("개발환경-구축", first.outcome.record.fileName)]);
    history.record("둘", "user", [notePath("개발환경-구축", second.outcome.record.fileName)]);
    await history.flush();

    const commits = await listCommits(layout);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.message).toBe("편집: 하나 외 1건");
  });

  it("사람과 AI 의 변경을 한 커밋에 섞지 않는다", async () => {
    const byUser = await createNote(layout, "개발환경-구축", "사람", NOW);
    const byAi = await createNote(layout, "개발환경-구축", "에이아이", NOW);
    if (!byUser.outcome.ok || !byAi.outcome.ok) throw new Error("노트 생성 실패");

    const history = createHistory(layout, { debounceMs: 5 });
    history.record("사람", "user", [notePath("개발환경-구축", byUser.outcome.record.fileName)]);
    history.record("에이아이", "ai", [notePath("개발환경-구축", byAi.outcome.record.fileName)]);
    await history.flush();

    const commits = await listCommits(layout);
    expect(commits).toHaveLength(2);
    expect(commits.map((commit) => commit.author)).toEqual(["ai", "user"]);
  });

  it("바뀐 파일이 없으면 커밋하지 않는다", async () => {
    const history = createHistory(layout, { debounceMs: 5 });
    history.record("변경 없음", "user", []);
    await history.flush();
    expect(await listCommits(layout)).toEqual([]);
  });

  it("파생물은 추적하지 않는다", async () => {
    await mkdir(join(root, ".devnote"), { recursive: true });
    await writeFile(join(root, ".devnote", "search.sqlite"), "x", "utf8");

    const history = createHistory(layout, { debounceMs: 5 });
    history.record("인덱스만 생성", "user", [".devnote/search.sqlite"]);
    await history.flush();

    expect(await listCommits(layout)).toEqual([]);
  });
});

describe("여러 프로세스가 함께 쓰는 기록", () => {
  it("두 기록이 동시에 커밋해도 둘 다 남는다", async () => {
    const first = await createNote(layout, "개발환경-구축", "앱 노트", NOW);
    const second = await createNote(layout, "개발환경-구축", "AI 노트", NOW);
    if (!first.outcome.ok || !second.outcome.ok) throw new Error("노트 생성 실패");
    // 앱과 MCP 서버처럼 서로 모르는 기록 둘
    const app = createHistory(layout, { debounceMs: 0 });
    const ai = createHistory(layout, { debounceMs: 0 });
    app.record("앱 노트", "user", [notePath("개발환경-구축", first.outcome.record.fileName)]);
    ai.record("AI 노트", "ai", [notePath("개발환경-구축", second.outcome.record.fileName)]);
    await Promise.all([app.flush(), ai.flush()]);
    const messages = (await listCommits(layout)).map((commit) => commit.message).sort();
    expect(messages).toEqual(["AI: AI 노트", "편집: 앱 노트"]);
    expect(existsSync(join(root, ".devnote", "history.lock"))).toBe(false);
  });

  it("죽은 프로세스가 남긴 오래된 잠금은 걷어 내고 커밋한다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "남은 잠금", NOW);
    if (!outcome.ok) throw new Error("노트 생성 실패");
    const lock = join(root, ".devnote", "history.lock");
    await writeFile(lock, "1 옛날", "utf8");
    const { utimes } = await import("node:fs/promises");
    const old = new Date(Date.now() - 60_000);
    await utimes(lock, old, old);
    const history = createHistory(layout, { debounceMs: 0 });
    history.record("남은 잠금", "user", [notePath("개발환경-구축", outcome.record.fileName)]);
    await history.flush();
    expect((await listCommits(layout))[0]?.message).toBe("편집: 남은 잠금");
  });
});
