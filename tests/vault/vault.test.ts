import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVault, type VaultSession } from "@main/vault/index.js";
import { validateDocument } from "@shared/schema/index.js";

const NOW = "2026-11-28T10:00:00.000Z";

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-session-"));
  vault = await openVault(root, {
    now: () => NOW,
    commitDebounceMs: 5,
    watch: false,
  });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

describe("Vault 열기", () => {
  it("폴더 구조와 설정을 만든다", async () => {
    expect(vault.config.schemaVersion).toBe(1);
    expect(vault.config.createdAt).toBe(NOW);

    const raw = await readFile(join(root, "vault.json"), "utf8");
    expect(JSON.parse(raw).schemaVersion).toBe(1);
  });

  it("git 저장소를 초기화한다", async () => {
    await expect(readFile(join(root, ".gitignore"), "utf8")).resolves.toContain(".index/");
  });

  it("다시 열어도 설정이 유지된다", async () => {
    await vault.close();
    const reopened = await openVault(root, {
      now: () => "2027-01-01T00:00:00.000Z",
      watch: false,
    });
    expect(reopened.config.createdAt).toBe(NOW);
    await reopened.close();
    vault = await openVault(root, { now: () => NOW, watch: false });
  });
});

describe("카테고리", () => {
  it("만들고 트리에 나타난다", async () => {
    const path = await vault.createCategory("", "개발환경 구축");
    expect(path).toBe("개발환경-구축");

    const tree = await vault.tree();
    expect(tree.children).toHaveLength(1);
    expect(tree.children[0]?.kind).toBe("category");
  });

  it("같은 이름이면 번호를 붙인다", async () => {
    await vault.createCategory("", "중복");
    expect(await vault.createCategory("", "중복")).toBe("중복-2");
  });

  it("중첩 카테고리를 만든다", async () => {
    const parent = await vault.createCategory("", "개발환경 구축");
    const child = await vault.createCategory(parent, "심화");
    expect(child).toBe("개발환경-구축/심화");
  });

  it("표시명을 바꿔도 폴더는 그대로다", async () => {
    const path = await vault.createCategory("", "옛 이름");
    await vault.renameCategory(path, "새 이름");

    const tree = await vault.tree();
    expect(tree.children[0]).toMatchObject({ path: "옛-이름", title: "새 이름" });
  });
});

describe("노트", () => {
  it("만들고 읽는다", async () => {
    const category = await vault.createCategory("", "개발환경 구축");
    const { outcome } = await vault.createNote(category, "WSL2 세팅");

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const html = await vault.readNote(category, outcome.record.fileName);
    expect(validateDocument(html).ok).toBe(true);
    expect(html).toContain("WSL2 세팅");
  });

  it("스키마를 어기는 저장은 거부한다", async () => {
    const category = await vault.createCategory("", "거부");
    const { outcome } = await vault.createNote(category, "노트");
    if (!outcome.ok) throw new Error("생성 실패");

    const saved = await vault.saveNote(
      category,
      outcome.record.fileName,
      '<article data-id="n_000000000000"><h1>제목</h1><script>x</script></article>',
    );
    expect(saved.ok).toBe(false);
  });

  it("옮기면 트리 위치가 바뀌고 ID 는 그대로다", async () => {
    const from = await vault.createCategory("", "출발");
    const to = await vault.createCategory("", "도착");
    const { outcome } = await vault.createNote(from, "이사 갈 노트");
    if (!outcome.ok) throw new Error("생성 실패");

    const moved = await vault.moveNote(from, outcome.record.fileName, to);
    expect(moved?.id).toBe(outcome.record.id);
    expect(moved?.categoryPath).toBe("도착");
  });

  it("휴지통으로 보내면 트리에서 사라진다", async () => {
    const category = await vault.createCategory("", "삭제");
    const { outcome } = await vault.createNote(category, "버릴 노트");
    if (!outcome.ok) throw new Error("생성 실패");

    await vault.trashNote(category, outcome.record.fileName);

    const tree = await vault.tree();
    expect(tree.noteCount).toBe(0);
  });
});

describe("자동 커밋", () => {
  it("노트를 만들면 편집 커밋이 남는다", async () => {
    const category = await vault.createCategory("", "커밋");
    await vault.createNote(category, "첫 노트");
    await vault.flush();

    const commits = await vault.commits();
    expect(commits).toHaveLength(1);
    expect(commits[0]?.message).toBe("편집: 첫 노트");
  });

  it("AI 가 쓴 변경은 따로 표시된다", async () => {
    const category = await vault.createCategory("", "작성자");
    await vault.createNote(category, "사람 노트", "user");
    await vault.flush();
    await vault.createNote(category, "AI 노트", "ai");
    await vault.flush();

    const commits = await vault.commits();
    expect(commits.map((commit) => commit.author)).toEqual(["ai", "user"]);
  });
});

describe("외부 변경 알림", () => {
  it("등록과 해제가 동작한다", async () => {
    const seen: number[] = [];
    const unsubscribe = vault.onExternalChange(() => seen.push(1));
    expect(typeof unsubscribe).toBe("function");
    unsubscribe();
    expect(seen).toEqual([]);
  });
});

describe("워처를 켠 Vault", () => {
  it("외부에서 만든 파일을 알린다", async () => {
    const watched = await openVault(await mkdtemp(join(tmpdir(), "devnote-watch-")), {
      now: () => NOW,
      watch: true,
    });

    try {
      const changes = await new Promise<readonly { path: string }[]>((resolve) => {
        const timer = setTimeout(() => resolve([]), 4000);
        watched.onExternalChange((batch) => {
          clearTimeout(timer);
          resolve(batch);
        });
        void writeFile(join(watched.layout.notes, "외부.html"), "x", "utf8");
      });

      expect(changes.some((change) => change.path.includes("외부.html"))).toBe(true);
    } finally {
      await watched.close();
      await rm(watched.layout.root, { recursive: true, force: true });
    }
  }, 10000);
});
