import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createNote,
  ensureCategory,
  layoutOf,
  listCategoryChildren,
  moveNote,
  noteFile,
  readNoteHtml,
  readNoteRecord,
  renameNote,
  saveNoteHtml,
  trashNote,
  uniqueNoteFileName,
  type VaultLayout,
} from "@main/vault/index.js";
import { validateDocument } from "@shared/schema/index.js";

const NOW = "2026-11-28T10:00:00.000Z";
const LATER = "2026-11-28T11:30:00.000Z";

let root: string;
let layout: VaultLayout;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-vault-"));
  layout = layoutOf(root);
  await ensureCategory(layout, "개발환경-구축", "개발환경 구축");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function expectCreated(outcome: Awaited<ReturnType<typeof createNote>>["outcome"]) {
  if (!outcome.ok) {
    throw new Error(`생성 실패: ${JSON.stringify(outcome.violations, null, 2)}`);
  }
  return outcome.record;
}

describe("노트 생성", () => {
  it("제목에서 파일명을 만들고 저장한다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "WSL2 세팅", NOW);
    const record = expectCreated(outcome);

    expect(record.fileName).toBe("WSL2-세팅.html");
    expect(record.title).toBe("WSL2 세팅");
    expect(record.id).toMatch(/^n_[0-9a-f]{12}$/);
    expect(record.created).toBe(NOW);
  });

  it("저장된 파일이 스키마 검증을 통과한다", async () => {
    await createNote(layout, "개발환경-구축", "WSL2 세팅", NOW);
    const html = await readNoteHtml(layout, "개발환경-구축", "WSL2-세팅.html");
    expect(validateDocument(html).ok).toBe(true);
  });

  it("같은 제목이면 파일명에 번호를 붙인다", async () => {
    await createNote(layout, "개발환경-구축", "중복", NOW);
    const second = await createNote(layout, "개발환경-구축", "중복", NOW);
    expect(expectCreated(second.outcome).fileName).toBe("중복-2.html");
  });

  it("두 노트의 ID 가 다르다", async () => {
    const first = await createNote(layout, "개발환경-구축", "하나", NOW);
    const second = await createNote(layout, "개발환경-구축", "둘", NOW);
    expect(expectCreated(first.outcome).id).not.toBe(expectCreated(second.outcome).id);
  });

  it("경로 길이를 보고한다", async () => {
    const { pathReport } = await createNote(layout, "개발환경-구축", "짧은 제목", NOW);
    expect(pathReport.limit).toBe(260);
    expect(pathReport.status).toBe("ok");
  });

  it("깊고 긴 경로는 경고를 낸다", async () => {
    const deep = ["가".repeat(40), "나".repeat(40), "다".repeat(40), "라".repeat(40)].join("/");
    await ensureCategory(layout, deep, "깊은 카테고리");
    const { pathReport } = await createNote(layout, deep, "제목", NOW);
    expect(["warn", "tooLong"]).toContain(pathReport.status);
  });
});

describe("노트 저장", () => {
  it("저장 시각을 찍는다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "시각", NOW);
    const record = expectCreated(outcome);

    const html = await readNoteHtml(layout, "개발환경-구축", record.fileName);
    const saved = await saveNoteHtml(layout, "개발환경-구축", record.fileName, html, LATER);

    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.record.updated).toBe(LATER);
      expect(saved.record.created).toBe(NOW);
    }
  });

  it("스키마를 어기면 파일을 건드리지 않는다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "보존", NOW);
    const record = expectCreated(outcome);
    const before = await readNoteHtml(layout, "개발환경-구축", record.fileName);

    const broken = before.replace("<p></p>", "<script>alert(1)</script>");
    const saved = await saveNoteHtml(layout, "개발환경-구축", record.fileName, broken, LATER);

    expect(saved.ok).toBe(false);
    if (!saved.ok) {
      expect(saved.violations.map((violation) => violation.kind)).toContain(
        "disallowedElement",
      );
    }
    expect(await readNoteHtml(layout, "개발환경-구축", record.fileName)).toBe(before);
  });
});

describe("노트 이름 변경", () => {
  it("제목과 파일명을 함께 바꾸고 ID 를 유지한다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "옛 제목", NOW);
    const before = expectCreated(outcome);

    const renamed = await renameNote(
      layout,
      "개발환경-구축",
      before.fileName,
      "새 제목",
      LATER,
    );

    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.record.title).toBe("새 제목");
      expect(renamed.record.fileName).toBe("새-제목.html");
      expect(renamed.record.id).toBe(before.id);
    }

    const children = await listCategoryChildren(layout, "개발환경-구축");
    expect(children.notes).toEqual(["새-제목.html"]);
  });
});

describe("노트 이동", () => {
  it("다른 카테고리로 옮겨도 ID 와 본문이 그대로다", async () => {
    await ensureCategory(layout, "펌웨어", "펌웨어");
    const { outcome } = await createNote(layout, "개발환경-구축", "옮길 노트", NOW);
    const before = expectCreated(outcome);
    const beforeHtml = await readNoteHtml(layout, "개발환경-구축", before.fileName);

    const moved = await moveNote(layout, "개발환경-구축", before.fileName, "펌웨어");

    expect(moved.record?.id).toBe(before.id);
    expect(await readNoteHtml(layout, "펌웨어", before.fileName)).toBe(beforeHtml);
    expect((await listCategoryChildren(layout, "개발환경-구축")).notes).toEqual([]);
  });

  it("옮긴 곳에 같은 이름이 있으면 번호를 붙인다", async () => {
    await ensureCategory(layout, "펌웨어", "펌웨어");
    await createNote(layout, "펌웨어", "겹침", NOW);
    const { outcome } = await createNote(layout, "개발환경-구축", "겹침", NOW);
    const source = expectCreated(outcome);

    const moved = await moveNote(layout, "개발환경-구축", source.fileName, "펌웨어");
    expect(moved.fileName).toBe("겹침-2.html");
  });
});

describe("노트 삭제", () => {
  it("휴지통으로 옮기고 원래 자리에서 사라진다", async () => {
    const { outcome } = await createNote(layout, "개발환경-구축", "버릴 노트", NOW);
    const record = expectCreated(outcome);

    await trashNote(layout, "개발환경-구축", record.fileName, NOW);

    expect((await listCategoryChildren(layout, "개발환경-구축")).notes).toEqual([]);
    await expect(readNoteHtml(layout, "개발환경-구축", record.fileName)).rejects.toThrow();
  });

  it("같은 시각에 같은 이름을 버려도 둘 다 남는다", async () => {
    await ensureCategory(layout, "펌웨어", "펌웨어");
    const first = expectCreated((await createNote(layout, "개발환경-구축", "같은", NOW)).outcome);
    const second = expectCreated((await createNote(layout, "펌웨어", "같은", NOW)).outcome);

    const trashedFirst = await trashNote(layout, "개발환경-구축", first.fileName, NOW);
    const trashedSecond = await trashNote(layout, "펌웨어", second.fileName, NOW);
    expect(trashedSecond).not.toBe(trashedFirst);
    expect(trashedSecond.endsWith("같은-2.html")).toBe(true);
  });
});

describe("파일명 충돌 회피", () => {
  it("빈 폴더에서는 그대로 쓴다", async () => {
    expect(await uniqueNoteFileName(layout, "개발환경-구축", "처음")).toBe("처음.html");
  });

  it("대소문자가 달라도 충돌로 본다", async () => {
    await createNote(layout, "개발환경-구축", "Case", NOW);
    expect(await uniqueNoteFileName(layout, "개발환경-구축", "case")).toBe("case-2.html");
  });
});

describe("카테고리", () => {
  it("메타를 만들고 표시명을 보관한다", async () => {
    const raw = await readFile(
      join(layout.notes, "개발환경-구축", "_category.json"),
      "utf8",
    );
    expect(JSON.parse(raw)).toEqual({ title: "개발환경 구축", order: [] });
  });

  it("하위 카테고리와 노트를 나눠 돌려준다", async () => {
    await ensureCategory(layout, "개발환경-구축/심화", "심화");
    await createNote(layout, "개발환경-구축", "노트", NOW);

    const children = await listCategoryChildren(layout, "개발환경-구축");
    expect(children.categories).toEqual(["심화"]);
    expect(children.notes).toEqual(["노트.html"]);
  });

  it("메타 파일은 노트로 세지 않는다", async () => {
    const children = await listCategoryChildren(layout, "개발환경-구축");
    expect(children.notes).toEqual([]);
  });

  it("노트 파일이 실제로 그 폴더에 생긴다", async () => {
    await createNote(layout, "개발환경-구축", "확인", NOW);
    const expected = noteFile(layout, "개발환경-구축", "확인.html");
    await expect(readFile(expected, "utf8")).resolves.toContain("확인");
  });
});
