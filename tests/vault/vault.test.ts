import { existsSync } from "node:fs";
import { mkdir, mkdtemp, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createVersionStore, openVault, type VaultSession } from "@main/vault/index.js";
import { validateDocument } from "@shared/schema/index.js";

const NOW = "2026-11-28T10:00:00.000Z";

/** 시험에서는 휴지통 대신 바로 지운다. */
const TEST_TRASH = (path: string): Promise<void> => rm(path, { recursive: true, force: true });

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-session-"));
  vault = await openVault(root, {
    now: () => NOW,
    watch: false,
    trash: TEST_TRASH,
  });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
});

describe("Vault 열기", () => {
  it("폴더 구조와 설정을 만든다", async () => {
    expect(vault.config.schemaVersion).toBe(1);
    expect(vault.config.createdAt).toBe(NOW);

    const raw = await readFile(join(root, "vault.json"), "utf8");
    expect(JSON.parse(raw).schemaVersion).toBe(1);
  });

  it("예전 판의 git 기록 폴더는 지운다", async () => {
    await vault.close();
    await mkdir(join(root, ".devnote", "history", "objects"), { recursive: true });
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH });
    expect(existsSync(join(root, ".devnote", "history"))).toBe(false);
  });

  it("다시 열어도 설정이 유지된다", async () => {
    await vault.close();
    const reopened = await openVault(root, {
      now: () => "2027-01-01T00:00:00.000Z",
      watch: false,
    });
    expect(reopened.config.createdAt).toBe(NOW);
    await reopened.close();
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH });
  });

  it("설정 파일의 형식이 깨졌으면 기본값으로 다시 쓴다", async () => {
    await vault.close();
    await writeFile(join(root, "vault.json"), '{ "favorites": ["n_a"', "utf8");
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH });
    expect(vault.config.favorites).toEqual([]);
    expect(JSON.parse(await readFile(join(root, "vault.json"), "utf8")).schemaVersion).toBe(1);
  });

  it("설정 파일을 읽지 못하면 기본값으로 열고 파일은 그대로 둔다", async () => {
    await vault.close();
    // 폴더로 바꿔 두면 어느 OS 에서나 있는데 읽을 수 없는 상태가 된다
    await rm(join(root, "vault.json"));
    await mkdir(join(root, "vault.json"));
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH });
    expect(vault.config.appearance.bodyFontSize).toBe(15);
    expect((await stat(join(root, "vault.json"))).isDirectory()).toBe(true);
    expect(existsSync(join(root, "vault.json.tmp"))).toBe(false);
  });
});

describe("카테고리", () => {
  it("만들고 트리에 나타난다", async () => {
    const path = (await vault.createCategory("", "개발환경 구축")).path;
    expect(path).toBe("개발환경-구축");

    const tree = await vault.tree();
    expect(tree.children).toHaveLength(1);
    expect(tree.children[0]?.kind).toBe("category");
  });

  it("같은 이름이면 번호를 붙인다", async () => {
    (await vault.createCategory("", "중복")).path;
    expect((await vault.createCategory("", "중복")).path).toBe("중복-2");
  });

  it("중첩 카테고리를 만든다", async () => {
    const parent = (await vault.createCategory("", "개발환경 구축")).path;
    const child = (await vault.createCategory(parent, "심화")).path;
    expect(child).toBe("개발환경-구축/심화");
  });

  it("만들 때 경로 길이를 보고한다", async () => {
    const created = await vault.createCategory("", "짧은");
    expect(created.pathReport.status).toBe("ok");
    expect(created.pathReport.path).toContain("_category.json");
  });

  it("옮기면 하위 카테고리와 노트가 함께 가고 ID 는 그대로다", async () => {
    const source = (await vault.createCategory("", "출발")).path;
    const child = (await vault.createCategory(source, "하위")).path;
    const target = (await vault.createCategory("", "도착")).path;
    const { outcome } = await vault.createNote(child, "따라갈 노트");
    if (!outcome.ok) throw new Error("생성 실패");

    const moved = await vault.moveCategory(source, target);
    expect(moved.path).toBe("도착/출발");

    const record = await vault.noteRecord("도착/출발/하위", outcome.record.fileName);
    expect(record?.id).toBe(outcome.record.id);
    const tree = await vault.tree();
    expect(tree.children.map((node) => (node.kind === "category" ? node.path : ""))).toEqual(["도착"]);
  });

  it("옮긴 곳에 같은 폴더명이 있으면 번호를 붙이고 표시명은 유지한다", async () => {
    const target = (await vault.createCategory("", "도착")).path;
    await vault.createCategory(target, "겹침");
    const source = (await vault.createCategory("", "겹침")).path;

    const moved = await vault.moveCategory(source, target);
    expect(moved.path).toBe("도착/겹침-2");
    const tree = await vault.tree();
    const arrived = tree.children[0];
    if (arrived?.kind !== "category") throw new Error("카테고리 아님");
    expect(arrived.children.map((node) => node.title)).toEqual(["겹침", "겹침"]);
  });

  it("자기 자신이나 하위로는 옮기지 않는다", async () => {
    const source = (await vault.createCategory("", "출발")).path;
    const child = (await vault.createCategory(source, "하위")).path;
    await expect(vault.moveCategory(source, source)).rejects.toThrow();
    await expect(vault.moveCategory(source, child)).rejects.toThrow();
  });

  it("같은 부모로 옮기면 아무것도 하지 않는다", async () => {
    const source = (await vault.createCategory("", "그대로")).path;
    const moved = await vault.moveCategory(source, "");
    expect(moved.path).toBe(source);
  });

  it("휴지통으로 보내면 안의 노트까지 트리에서 사라진다", async () => {
    const source = (await vault.createCategory("", "버릴 곳")).path;
    await vault.createNote(source, "안의 노트");
    await vault.trashCategory(source);

    const tree = await vault.tree();
    expect(tree.children).toHaveLength(0);
    expect(tree.noteCount).toBe(0);
  });

  it("옮긴 뒤 지운 폴더도 휴지통에 이름·노트 수와 함께 들어간다", async () => {
    const source = (await vault.createCategory("", "출발")).path;
    const target = (await vault.createCategory("", "도착")).path;
    await vault.createNote(source, "노트");
    const moved = await vault.moveCategory(source, target);
    await vault.trashCategory(moved.path);

    const [entry] = await vault.trashEntries();
    expect(entry).toMatchObject({ kind: "folder", title: "출발", parentPath: target, author: "user" });
    expect(entry?.noteIds).toHaveLength(1);
  });

  it("이름을 바꾸면 실제 폴더 이름도 바뀌고, 안의 것과 순서 자리는 그대로다", async () => {
    const path = (await vault.createCategory("", "옛 이름")).path;
    const child = (await vault.createCategory(path, "하위")).path;
    const { outcome } = await vault.createNote(child, "안의 노트");
    if (!outcome.ok) throw new Error("생성 실패");
    await vault.createCategory("", "가 폴더");
    const renamed = await vault.renameCategory(path, "새 이름");

    expect(renamed.path).toBe("새-이름");
    expect(existsSync(join(root, "notes", "옛-이름"))).toBe(false);
    const tree = await vault.tree();
    expect(tree.children.map((node) => node.title)).toEqual(["새 이름", "가 폴더"]);
    expect(tree.children[0]).toMatchObject({ path: "새-이름", title: "새 이름" });
    expect((await vault.noteRecord("새-이름/하위", outcome.record.fileName))?.id).toBe(outcome.record.id);
  });

  it("같은 이름의 폴더가 있으면 번호를 붙이고, 폴더명이 이미 맞으면 그대로 둔다", async () => {
    await vault.createCategory("", "겹침");
    const path = (await vault.createCategory("", "다른 이름")).path;
    expect((await vault.renameCategory(path, "겹침")).path).toBe("겹침-2");
    expect((await vault.renameCategory("겹침-2", "겹침")).path).toBe("겹침-2");
    const english = (await vault.createCategory("", "driver")).path;
    expect((await vault.renameCategory(english, "Driver")).path).toBe("Driver");
    expect(await readdir(join(root, "notes"))).toContain("Driver");
  });

  it("같은 이름의 파일이 있으면 덮어쓰지 않고 번호를 붙인다", async () => {
    const path = (await vault.createCategory("", "옛 이름")).path;
    await writeFile(join(root, "notes", "새-이름"), "사용자 파일", "utf8");
    expect((await vault.renameCategory(path, "새 이름")).path).toBe("새-이름-2");
    expect(await readFile(join(root, "notes", "새-이름"), "utf8")).toBe("사용자 파일");
  });

  // 열린 파일이 폴더 이름 바꾸기를 막는 것은 Windows 뿐이다
  it.runIf(process.platform === "win32")("안의 파일이 잠겨 폴더명을 바꾸지 못하면 표시명도 그대로다", async () => {
    const path = (await vault.createCategory("", "옛 이름")).path;
    const locked = await open(join(root, "notes", path, "_category.json"), "r");
    try {
      await expect(vault.renameCategory(path, "새 이름")).rejects.toThrow();
    } finally {
      await locked.close();
    }
    expect((await vault.tree()).children[0]).toMatchObject({ path: "옛-이름", title: "옛 이름" });
  }, 20000);
});

describe("노트", () => {
  it("만들고 읽는다", async () => {
    const category = (await vault.createCategory("", "개발환경 구축")).path;
    const { outcome } = await vault.createNote(category, "WSL2 세팅");

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const html = await vault.readNote(category, outcome.record.fileName);
    expect(validateDocument(html).ok).toBe(true);
    expect(html).toContain("WSL2 세팅");
  });

  it("다른 노트의 제목에 ID 를 주면 파일에 ID 만 적고 수정일·버전 기록은 그대로다", async () => {
    const { outcome } = await vault.createNote("", "대상");
    if (!outcome.ok) throw new Error("생성 실패");
    const { fileName, id } = outcome.record;
    const saved = await vault.saveNote("", fileName, outcome.html.replace("</h1>", "</h1><h2>개요</h2><p>본문</p>"));
    if (!saved.ok) throw new Error("저장 실패");
    const versionsBefore = (await vault.versions(id)).length;

    const headingId = await vault.assignHeadingId("", fileName, 0, "개요");
    expect(headingId).toMatch(/^h_[0-9a-f]{12}$/);
    const after = await vault.readNote("", fileName);
    expect(after).toBe(saved.html.replace("<h2>개요</h2>", `<h2 data-id="${headingId}">개요</h2>`));
    expect(await vault.versions(id)).toHaveLength(versionsBefore);
    expect(await vault.assignHeadingId("", fileName, 0, "개요")).toBe(headingId);
    expect(await vault.assignHeadingId("", fileName, 0, "다른 글")).toBeNull();
  });

  it("스키마를 어기는 저장은 거부한다", async () => {
    const category = (await vault.createCategory("", "거부")).path;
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
    const from = (await vault.createCategory("", "출발")).path;
    const to = (await vault.createCategory("", "도착")).path;
    const { outcome } = await vault.createNote(from, "이사 갈 노트");
    if (!outcome.ok) throw new Error("생성 실패");

    const moved = await vault.moveNote(from, outcome.record.fileName, to);
    expect(moved.record?.id).toBe(outcome.record.id);
    expect(moved.record?.categoryPath).toBe("도착");
    expect(moved.pathReport.status).toBe("ok");
  });

  it("이미지 src 를 노트 위치에 맞춰 쓰고, 옮기면 다시 쓴다", async () => {
    const from = (await vault.createCategory("", "출발")).path;
    const parent = (await vault.createCategory("", "도착")).path;
    const to = (await vault.createCategory(parent, "안쪽")).path;
    const { outcome } = await vault.createNote(from, "그림 노트");
    if (!outcome.ok) throw new Error("생성 실패");
    const figure = '<figure data-img="img_0123456789ab"><img src="devnote-asset://img_0123456789ab/composite.png"></figure>';
    const saved = await vault.saveNote(from, outcome.record.fileName, outcome.html.replace("</h1>", `</h1>${figure}`));
    expect(saved.ok && saved.html).toContain('src="../../assets/img_0123456789ab/composite.png"');

    const moved = await vault.moveNote(from, outcome.record.fileName, to);
    const html = await vault.readNote(to, moved.fileName);
    expect(html).toContain('src="../../../assets/img_0123456789ab/composite.png"');

    const lifted = await vault.moveCategory(to, "");
    expect(await vault.readNote(lifted.path, moved.fileName)).toContain('src="../../assets/img_0123456789ab/composite.png"');
  });

  it("깊은 곳으로 옮기면 경로 길이를 보고한다", async () => {
    let deep = "";
    for (let level = 0; level < 5; level += 1) {
      deep = (await vault.createCategory(deep, `아주 긴 한글 카테고리 이름 ${level} 단계 `.repeat(2))).path;
    }
    const { outcome } = await vault.createNote("", "긴 제목의 노트 ".repeat(4));
    if (!outcome.ok) throw new Error("생성 실패");

    const moved = await vault.moveNote("", outcome.record.fileName, deep);
    expect(moved.pathReport.status).not.toBe("ok");
    expect(moved.pathReport.length).toBeGreaterThan(200);
  });

  it("휴지통으로 보내면 트리에서 사라진다", async () => {
    const category = (await vault.createCategory("", "삭제")).path;
    const { outcome } = await vault.createNote(category, "버릴 노트");
    if (!outcome.ok) throw new Error("생성 실패");

    await vault.trashNote(category, outcome.record.fileName);

    const tree = await vault.tree();
    expect(tree.noteCount).toBe(0);
  });
});

/** 본문 하나짜리 노트 파일 */
function noteHtml(id: string, title: string, body: string): string {
  return `<article data-id="${id}" data-created="${NOW}" data-updated="${NOW}"><h1>${title}</h1><p>${body}</p></article>`;
}

async function createdNote(category: string, title: string): Promise<{ readonly id: string; readonly fileName: string }> {
  const { outcome } = await vault.createNote(category, title);
  if (!outcome.ok) throw new Error("만들지 못함");
  return { id: outcome.record.id, fileName: outcome.record.fileName };
}

async function bodyOf(category: string, fileName: string): Promise<string> {
  return /<p>(.*?)<\/p>/.exec(await vault.readNote(category, fileName))?.[1] ?? "";
}

describe("편집기 저장", () => {
  it("파일이 편집기가 아는 내용 그대로면 쓴다", async () => {
    const category = (await vault.createCategory("", "편집")).path;
    const note = await createdNote(category, "노트");
    const known = await vault.readNote(category, note.fileName);
    const saved = await vault.saveEditedNote(category, note.fileName, noteHtml(note.id, "노트", "내 글"), known);
    expect(saved.ok).toBe(true);
    expect(await vault.readNote(category, note.fileName)).toContain("내 글");
  });

  it("밖에서 바뀐 것을 편집기가 모르면 쓰지 않고 바뀐 내용을 돌려준다", async () => {
    const category = (await vault.createCategory("", "편집")).path;
    const note = await createdNote(category, "노트");
    const known = await vault.readNote(category, note.fileName);
    const outside = noteHtml(note.id, "노트", "밖의 글");
    await writeFile(join(vault.layout.notes, category, note.fileName), outside, "utf8");

    const saved = await vault.saveEditedNote(category, note.fileName, noteHtml(note.id, "노트", "내 글"), known);
    expect(saved).toEqual({ ok: false, changedOnDisk: outside });
    expect(await vault.readNote(category, note.fileName)).toBe(outside);
  });

  it("앱이 스스로 고쳐 쓴 파일은 편집기가 몰라도 쓴다", async () => {
    const category = (await vault.createCategory("", "편집")).path;
    const note = await createdNote(category, "옛 제목");
    const known = await vault.readNote(category, note.fileName);
    const renamed = await vault.renameNote(category, note.fileName, "새 제목");
    if (!renamed.ok) throw new Error("이름을 바꾸지 못함");

    const saved = await vault.saveEditedNote(category, renamed.record.fileName, noteHtml(note.id, "새 제목", "내 글"), known);
    expect(saved.ok).toBe(true);
  });

  it("밖에서 지운 노트는 다시 만들지 않는다", async () => {
    const category = (await vault.createCategory("", "편집")).path;
    const note = await createdNote(category, "노트");
    const known = await vault.readNote(category, note.fileName);
    const file = join(vault.layout.notes, category, note.fileName);
    await rm(file);

    const saved = await vault.saveEditedNote(category, note.fileName, noteHtml(note.id, "노트", "내 글"), known);
    expect(saved).toEqual({ ok: false, changedOnDisk: null });
    expect(existsSync(file)).toBe(false);
  });
});

describe("버전 기록", () => {
  it("내 편집은 마지막 버전에서 10분이 지났을 때만 고치기 전 상태를 남긴다", async () => {
    const category = (await vault.createCategory("", "버전")).path;
    const note = await createdNote(category, "편집");
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "편집", "첫째"));
    // 빈 노트였던 상태는 남기지 않는다
    expect(await vault.versions(note.id)).toHaveLength(0);
    await createVersionStore(vault.layout).snapshot(note.id, noteHtml(note.id, "편집", "옛 판"), "user", new Date(Date.now() - 11 * 60 * 1000).toISOString());

    await vault.saveNote(category, note.fileName, noteHtml(note.id, "편집", "둘째"));
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "편집", "셋째"));
    const versions = await vault.versions(note.id);
    expect(versions.map((version) => version.author)).toEqual(["user", "user"]);
    expect(await vault.readVersion(note.id, versions[0]?.id ?? "")).toContain("첫째");
  });

  it("AI 가 고치면 그 전의 사용자 편집과 고친 뒤가 남는다", async () => {
    const category = (await vault.createCategory("", "AI")).path;
    const note = await createdNote(category, "고칠 노트");
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "고칠 노트", "사람이 쓴 것"));
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "고칠 노트", "AI 가 쓴 것"), "ai");

    const versions = await vault.versions(note.id);
    expect(versions.map((version) => version.author)).toEqual(["ai", "user"]);
    expect(await vault.readVersion(note.id, versions[1]?.id ?? "")).toContain("사람이 쓴 것");
  });

  it("다른 프로그램이 덮은 노트를 고치면 덮인 내 내용과 바뀐 상태를 남긴다", async () => {
    const category = (await vault.createCategory("", "외부")).path;
    const note = await createdNote(category, "밖");
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "밖", "앱에서"));
    await writeFile(join(vault.layout.notes, category, note.fileName), noteHtml(note.id, "밖", "메모장에서"), "utf8");
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "밖", "다시 앱에서"));

    const versions = await vault.versions(note.id);
    expect(versions.map((version) => version.author)).toEqual(["external", "user"]);
    expect(await vault.readVersion(note.id, versions[0]?.id ?? "")).toContain("메모장에서");
    expect(await vault.readVersion(note.id, versions[1]?.id ?? "")).toContain("앱에서");
  });

  it("되돌리면 지금 상태를 남기고 그 버전의 본문으로 바뀐다. 제목은 지금 것을 둔다", async () => {
    const category = (await vault.createCategory("", "되돌리기")).path;
    const note = await createdNote(category, "옛 제목");
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "옛 제목", "처음 글"));
    await vault.saveNote(category, note.fileName, noteHtml(note.id, "옛 제목", "망친 글"));
    const [first] = await vault.versions(note.id);
    const renamed = await vault.renameNote(category, note.fileName, "새 제목");
    if (!renamed.ok) throw new Error("이름 바꾸기 실패");

    const restored = await vault.restoreVersion(category, renamed.record.fileName, first?.id ?? "");
    expect(restored.ok).toBe(true);
    expect(await bodyOf(category, renamed.record.fileName)).toBe("처음 글");
    expect(await vault.readNote(category, renamed.record.fileName)).toContain("<h1>새 제목</h1>");
    const versions = await vault.versions(note.id);
    expect(versions.map((version) => version.author)).toEqual(["restore", "user", "user"]);
    expect(await vault.readVersion(note.id, versions[1]?.id ?? "")).toContain("망친 글");
  });

  describe("이미지 편집", () => {
    const PIXEL = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
    const DRAWN = new Uint8Array([1, 2, 3]);
    const sceneOf = (...ids: string[]) => ({ version: 2 as const, base: { w: 1, h: 1 }, crop: null, elements: ids.map((id) => ({ id, type: "rectangle", x: 0, y: 0 })) });
    const marksOf = async (imageId: string): Promise<string[]> => {
      const scene = await vault.readScene(imageId as never);
      return scene.version === 2 ? scene.elements.map((element) => element.id) : [];
    };
    const withImage = (html: string, imageId: string, width = 1): string =>
      html.replace("</article>", `<figure data-img="${imageId}"><img src="x" width="${width}" height="1"><figcaption></figcaption></figure></article>`);

    async function noteWithImage(title: string) {
      const note = await createdNote("", title);
      const { imageId } = await vault.importImage(PIXEL);
      await vault.saveNote("", note.fileName, withImage(noteHtml(note.id, title, "글"), imageId));
      return { ...note, imageId, location: { categoryPath: "", fileName: note.fileName } };
    }

    it("그림을 고치면 고치기 전 장면이 버전으로 남고, 10분 안에 또 고치면 남기지 않는다", async () => {
      const { id, imageId, location } = await noteWithImage("그림 편집");
      await vault.saveImageEdit(imageId, sceneOf("a"), PIXEL, [], { note: location });
      await vault.saveImageEdit(imageId, sceneOf("a", "b"), PIXEL, [], { note: location });
      const versions = await vault.versions(id);
      expect(versions.map((version) => version.author)).toEqual(["user"]);
      expect(await vault.versionScenes(id, versions[0]?.id ?? "")).toEqual([{ imageId, scene: expect.objectContaining({ elements: [] }) }]);
      expect(await vault.changedVersionScenes(id, versions[0]?.id ?? "")).toHaveLength(1);
    });

    it("그림 편집이 끝나 노트에 새 그림 크기를 적는 저장은 버전을 따로 남기지 않는다", async () => {
      const { id, fileName, imageId, location } = await noteWithImage("그림 크기");
      // 마지막 버전이 지금 상태와 같고 10분이 지났다
      await createVersionStore(vault.layout).snapshot(id, await vault.readNote("", fileName), "user", new Date(Date.now() - 11 * 60 * 1000).toISOString());
      await vault.saveImageEdit(imageId, sceneOf("a"), PIXEL, [], { note: location });
      await vault.saveNote("", fileName, withImage(noteHtml(id, "그림 크기", "글"), imageId, 7));
      expect(await vault.versions(id)).toHaveLength(1);
      // 글을 고치면 다시 남긴다
      await vault.saveNote("", fileName, withImage(noteHtml(id, "그림 크기", "고친 글"), imageId, 7));
      expect(await vault.versions(id)).toHaveLength(2);
    });

    it("AI 가 그림만 고쳐도 고치기 전과 뒤가 남는다", async () => {
      const { id, imageId, location } = await noteWithImage("AI 그림");
      await vault.saveImageEdit(imageId, sceneOf("a"), PIXEL, [], { author: "ai", note: location });
      const versions = await vault.versions(id);
      expect(versions.map((version) => version.author)).toEqual(["ai", "user"]);
      expect(await vault.changedVersionScenes(id, versions[0]?.id ?? "")).toEqual([]);
    });

    it("되돌리면 그 버전의 장면과 합성 그림으로 바뀌고, 되돌린 것도 다시 무를 수 있다", async () => {
      const { id, fileName, imageId, location } = await noteWithImage("그림 되돌리기");
      await vault.saveImageEdit(imageId, sceneOf("a"), PIXEL, [], { note: location });
      const [before] = await vault.versions(id);
      const restored = await vault.restoreVersion("", fileName, before?.id ?? "", new Map([[imageId, DRAWN]]));
      expect(restored.ok).toBe(true);
      expect(await marksOf(imageId)).toEqual([]);
      const composite = join(vault.layout.assets, imageId, "composite.png");
      expect(new Uint8Array(await readFile(composite))).toEqual(DRAWN);

      const versions = await vault.versions(id);
      expect(versions.map((version) => version.author)).toEqual(["restore", "user", "user"]);
      // 합성 그림을 주지 않으면 지워, 화면이 장면으로 다시 그리게 한다
      await vault.restoreVersion("", fileName, versions[1]?.id ?? "");
      expect(await marksOf(imageId)).toEqual(["a"]);
      expect(existsSync(composite)).toBe(false);
    });

    it("다른 노트도 쓰는 그림은 사본으로 떼어 되돌린다", async () => {
      const { id, fileName, imageId, location } = await noteWithImage("함께 쓰는 그림");
      await vault.saveImageEdit(imageId, sceneOf("a"), PIXEL, [], { note: location });
      const other = await createdNote("", "다른 노트");
      await vault.saveNote("", other.fileName, withImage(noteHtml(other.id, "다른 노트", "글"), imageId));
      const [before] = await vault.versions(id);
      await vault.restoreVersion("", fileName, before?.id ?? "", new Map([[imageId, DRAWN]]));

      const copy = /data-img="(img_[0-9a-f]{12})"/.exec(await vault.readNote("", fileName))?.[1] ?? "";
      expect(copy).not.toBe(imageId);
      expect(await marksOf(copy)).toEqual([]);
      expect(await marksOf(imageId)).toEqual(["a"]);
    });

    it("지운 버전만 쓰던 장면은 함께 지우고, 남은 버전의 장면은 둔다", async () => {
      const { id, fileName, imageId } = await noteWithImage("장면 정리");
      const store = createVersionStore(vault.layout);
      const html = await vault.readNote("", fileName);
      const old = Date.now() - 40 * 24 * 60 * 60 * 1000;
      for (let index = 0; index < 11; index += 1) {
        await vault.saveImageEdit(imageId, sceneOf(`m${index}`), PIXEL);
        await store.snapshot(id, html, "user", new Date(old + index * 1000).toISOString());
      }
      const scenes = join(vault.layout.root, ".devnote", "versions", id, "scenes");
      expect(await readdir(scenes)).toHaveLength(11);
      // 막 쓴 장면은 다른 프로세스가 쓰는 중일 수 있어 두고, 시간이 지난 뒤 지운다
      await store.prune(new Set([id]));
      expect(await readdir(scenes)).toHaveLength(11);
      await store.prune(new Set([id]), new Date(Date.now() + 2 * 60 * 60 * 1000));
      expect(await readdir(scenes)).toHaveLength(10);
      const kept = await store.list(id);
      expect(kept).toHaveLength(10);
      for (const version of kept) expect(Object.keys(await store.readScenes(id, version.id))).toEqual([imageId]);
    });
  });

  it("옮겨도 버전이 따라온다(노트 ID 로 묶는다)", async () => {
    const from = (await vault.createCategory("", "여기")).path;
    const to = (await vault.createCategory("", "저기")).path;
    const note = await createdNote(from, "옮길 노트");
    await vault.saveNote(from, note.fileName, noteHtml(note.id, "옮길 노트", "내용"));
    await vault.saveNote(from, note.fileName, noteHtml(note.id, "옮길 노트", "고친 내용"));
    await vault.moveNote(from, note.fileName, to);
    expect(await vault.versions(note.id)).toHaveLength(1);
  });

  it("30일 지난 버전은 지우되 노트마다 최근 10개는 남기고, 없는 노트의 기록은 모두 지운다", async () => {
    const store = createVersionStore(vault.layout);
    const kept = "n_aaaaaaaaaaaa";
    const gone = "n_bbbbbbbbbbbb";
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    for (let index = 0; index < 12; index += 1) {
      const at = new Date(old.getTime() + index * 1000).toISOString();
      await store.snapshot(kept, `판 ${index}`, "user", at);
      await store.snapshot(gone, `판 ${index}`, "user", at);
    }
    await store.snapshot(kept, "오늘 판", "user");
    await store.prune(new Set([kept]));
    expect(await store.list(kept)).toHaveLength(10);
    expect(await store.list(gone)).toHaveLength(0);
  });
});

describe("휴지통", () => {
  it("지운 노트를 되살리면 원래 폴더의 원래 순서 자리로 돌아온다", async () => {
    const category = (await vault.createCategory("", "순서")).path;
    const a = await createdNote(category, "가");
    const b = await createdNote(category, "나");
    const c = await createdNote(category, "다");
    await vault.setChildOrder(category, [c.fileName, a.fileName, b.fileName]);
    const entry = await vault.trashNote(category, a.fileName);
    expect(entry).toMatchObject({ kind: "note", title: "가", parentPath: category });
    let tree = await vault.tree();
    const titles = (): string[] => {
      const folder = tree.children.find((child) => child.kind === "category");
      return folder?.kind === "category" ? folder.children.map((child) => child.title) : [];
    };
    expect(titles()).toEqual(["다", "나"]);

    const restored = await vault.restoreTrashEntry(entry.id);
    expect(restored).toMatchObject({ kind: "note", categoryPath: category, fileName: a.fileName, movedToRoot: false });
    tree = await vault.tree();
    expect(titles()).toEqual(["다", "가", "나"]);
    expect(await vault.trashEntries()).toHaveLength(0);
  });

  it("원래 폴더가 없어졌으면 맨 위로 돌아오고, 폴더는 안의 노트와 함께 돌아온다", async () => {
    const parent = (await vault.createCategory("", "부모")).path;
    const child = (await vault.createCategory(parent, "자식")).path;
    await createdNote(child, "안쪽");
    const childEntry = await vault.trashCategory(child);
    await vault.trashCategory(parent);

    const restored = await vault.restoreTrashEntry(childEntry.id);
    expect(restored).toMatchObject({ kind: "folder", path: "자식", movedToRoot: true });
    const tree = await vault.tree();
    const folder = tree.children.find((entry) => entry.kind === "category");
    expect(folder?.kind === "category" ? folder.children.map((entry) => entry.title) : []).toEqual(["안쪽"]);
  });

  it("같은 이름이 생겼으면 번호를 붙여 되살린다", async () => {
    const category = (await vault.createCategory("", "겹침")).path;
    const first = await createdNote(category, "같은 이름");
    const entry = await vault.trashNote(category, first.fileName);
    await createdNote(category, "같은 이름");
    const restored = await vault.restoreTrashEntry(entry.id);
    expect(restored.kind === "note" ? restored.fileName : "").toBe("같은-이름-2.html");
  });

  it("지운 뒤 위 폴더 이름을 바꿔도 바뀐 폴더로 되살린다", async () => {
    const outer = (await vault.createCategory("", "바깥")).path;
    const inner = (await vault.createCategory(outer, "안쪽")).path;
    const note = await createdNote(inner, "지운 노트");
    const entry = await vault.trashNote(inner, note.fileName);
    await vault.renameCategory(outer, "새 바깥");
    expect(await vault.restoreTrashEntry(entry.id)).toMatchObject({ kind: "note", categoryPath: "새-바깥/안쪽", movedToRoot: false });
  });

  it("폴더 노트를 지웠다 되살리면 다시 폴더 노트가 된다", async () => {
    const folder = await vault.createCategory("", "소개 폴더");
    const created = await vault.createFolderNote(folder.path);
    if (!created.outcome.ok) throw new Error("실패");
    await vault.removeFolderNote(folder.path);
    const [entry] = await vault.trashEntries();
    await vault.restoreTrashEntry(entry?.id ?? "");
    const tree = await vault.tree();
    const node = tree.children.find((child) => child.kind === "category");
    expect(node?.kind === "category" ? node.introNoteId : null).toBe(created.outcome.record.id);
  });

  it("완전히 삭제하면 목록에서 사라지고, 30일 지난 것은 열 때 OS 휴지통으로 넘긴다", async () => {
    const category = (await vault.createCategory("", "비우기")).path;
    const note = await createdNote(category, "영구 삭제");
    const entry = await vault.trashNote(category, note.fileName);
    await vault.deleteTrashEntry(entry.id);
    expect(await vault.trashEntries()).toHaveLength(0);

    await vault.close();
    vault = await openVault(root, { now: () => "2026-01-01T00:00:00.000Z", watch: false, trash: TEST_TRASH });
    const old = await createdNote(category, "오래된 노트");
    await vault.trashNote(category, old.fileName);
    await vault.close();
    const sent: string[] = [];
    vault = await openVault(root, { now: () => NOW, watch: false, trash: async (path) => void sent.push(path), housekeeping: true });
    await expect.poll(() => vault.trashEntries().then((entries) => entries.length)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("오래된 항목 하나를 OS 휴지통으로 넘기지 못해도 나머지는 정리하고, 실패한 것은 남긴다", async () => {
    const category = (await vault.createCategory("", "정리")).path;
    await vault.close();
    vault = await openVault(root, { now: () => "2026-01-01T00:00:00.000Z", watch: false, trash: TEST_TRASH });
    const stuck = await createdNote(category, "막히는 노트");
    const fine = await createdNote(category, "보낼 노트");
    // 새것부터 정리하므로 막히는 것을 나중에 지워 먼저 걸리게 한다
    await vault.trashNote(category, fine.fileName);
    const stuckEntry = await vault.trashNote(category, stuck.fileName);
    await vault.close();
    vault = await openVault(root, {
      now: () => NOW,
      watch: false,
      housekeeping: true,
      trash: async (path) => {
        if (path.endsWith(stuck.fileName)) throw new Error("경로가 너무 길다");
      },
    });
    // 정리는 열린 뒤 뒤에서 돈다. 시험을 한꺼번에 돌려 느려져도 끝날 때까지 기다린다
    await expect.poll(() => vault.trashEntries().then((entries) => entries.map((entry) => entry.id)), { timeout: 10_000 }).toEqual([stuckEntry.id]);
  });
});

describe("즐겨찾기", () => {
  it("vault.json 에 순서대로 쓰고 다시 열어도 남는다. 글꼴을 바꿔도 지워지지 않는다", async () => {
    expect(vault.config.favorites).toEqual([]);
    expect(await vault.updateFavorites(["n_b", "n_a", "n_b"])).toEqual(["n_b", "n_a"]);
    await vault.updateAppearance({ bodyFontSize: 17 });
    expect(JSON.parse(await readFile(join(root, "vault.json"), "utf8")).favorites).toEqual(["n_b", "n_a"]);

    await vault.close();
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH });
    expect(vault.config.favorites).toEqual(["n_b", "n_a"]);
  });

  it("열 때 정리하며 트리에도 휴지통에도 없는 노트를 뺀다. 휴지통의 노트는 남긴다", async () => {
    const category = (await vault.createCategory("", "즐겨찾기")).path;
    const kept = await createdNote(category, "남는 노트");
    const trashed = await createdNote(category, "휴지통 노트");
    await vault.trashNote(category, trashed.fileName);
    await vault.updateFavorites(["n_gone", trashed.id, kept.id]);

    await vault.close();
    vault = await openVault(root, { now: () => NOW, watch: false, trash: TEST_TRASH, housekeeping: true });
    await expect.poll(() => vault.config.favorites).toEqual([trashed.id, kept.id]);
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
      trash: TEST_TRASH,
    });

    try {
      // macOS(FSEvents)는 감시를 켠 직후 잠깐의 변경을 놓칠 수 있다. 알림이 올 때까지 0.5초마다 다시 쓴다
      const changes = await new Promise<readonly { path: string }[]>((resolve) => {
        let writes = 0;
        const write = (): void => {
          writes += 1;
          void writeFile(join(watched.layout.notes, "외부.html"), "x".repeat(writes), "utf8");
        };
        const rewrite = setInterval(write, 500);
        const timer = setTimeout(() => {
          clearInterval(rewrite);
          resolve([]);
        }, 6000);
        watched.onExternalChange((batch) => {
          clearInterval(rewrite);
          clearTimeout(timer);
          resolve(batch);
        });
        write();
      });

      expect(changes.some((change) => change.path.includes("외부.html"))).toBe(true);
    } finally {
      await watched.close();
      await rm(watched.layout.root, { recursive: true, force: true, maxRetries: 5 });
    }
  }, 10000);

  it("자기 저장은 알리지 않고, 저장 직후의 외부 변경은 알린다", async () => {
    const watched = await openVault(await mkdtemp(join(tmpdir(), "devnote-watch-")), {
      now: () => NOW,
      watch: true,
      trash: TEST_TRASH,
    });

    try {
      const { outcome } = await watched.createNote("", "감시");
      if (!outcome.ok) throw new Error("생성 실패");
      const file = join(watched.layout.notes, outcome.record.fileName);
      await new Promise((resolve) => setTimeout(resolve, 600));

      const seen: string[] = [];
      watched.onExternalChange((batch) => seen.push(...batch.map((change) => change.path)));

      const html = await readFile(file, "utf8");
      await watched.saveNote("", outcome.record.fileName, html.replace("</article>", "<p>앱이 씀</p></article>"));
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(seen).toEqual([]);

      await watched.saveNote("", outcome.record.fileName, html.replace("</article>", "<p>앱이 또 씀</p></article>"));
      await writeFile(file, html.replace("</article>", "<p>밖에서 씀</p></article>"), "utf8");
      // 알림 지연은 OS 마다 달라 올 때까지 기다린다
      await expect.poll(() => seen, { timeout: 10_000 }).toContain(`notes/${outcome.record.fileName}`);
    } finally {
      await watched.close();
      await rm(watched.layout.root, { recursive: true, force: true, maxRetries: 5 });
    }
  }, 10000);

  it("감시 중에도 하위 폴더가 있는 카테고리의 이름을 바꾼다", async () => {
    const watched = await openVault(await mkdtemp(join(tmpdir(), "devnote-watch-")), { now: () => NOW, watch: true, trash: TEST_TRASH });
    try {
      const source = (await watched.createCategory("", "옛 이름")).path;
      const child = (await watched.createCategory(source, "하위")).path;
      await watched.createNote(child, "노트");
      expect((await watched.renameCategory(source, "새 이름")).path).toBe("새-이름");
    } finally {
      await watched.close();
      await rm(watched.layout.root, { recursive: true, force: true, maxRetries: 5 });
    }
  }, 10000);

  it("감시 중에도 하위 폴더가 있는 카테고리를 옮기고 지운다", async () => {
    const watched = await openVault(await mkdtemp(join(tmpdir(), "devnote-watch-")), {
      now: () => NOW,
      watch: true,
      trash: TEST_TRASH,
    });

    try {
      const source = (await watched.createCategory("", "출발")).path;
      const child = (await watched.createCategory(source, "하위")).path;
      await watched.createNote(child, "노트");
      const target = (await watched.createCategory("", "도착")).path;

      const moved = await watched.moveCategory(source, target);
      expect(moved.path).toBe("도착/출발");
      await watched.trashCategory(target);
      expect((await watched.tree()).children).toHaveLength(0);
    } finally {
      await watched.close();
      await rm(watched.layout.root, { recursive: true, force: true, maxRetries: 5 });
    }
  }, 10000);
});

describe("노트 복사", () => {
  it("같은 카테고리에 붙이면 새 ID·'(사본)' 제목, 다른 카테고리면 원래 제목", async () => {
    const created = await vault.createNote("", "원본");
    if (!created.outcome.ok) throw new Error("실패");
    const original = created.outcome.record;
    const html = await vault.readNote("", original.fileName);
    await vault.saveNote("", original.fileName, html.replace("</h1>", "</h1><p>본문 내용</p>"));
    const copy = await vault.copyNote("", original.fileName, "");
    if (!copy.outcome.ok) throw new Error("복제 실패");
    expect(copy.outcome.record.title).toBe("원본 (사본)");
    expect(copy.outcome.record.id).not.toBe(original.id);
    expect(await vault.readNote("", copy.outcome.record.fileName)).toContain("<p>본문 내용</p>");
    const again = await vault.copyNote("", original.fileName, "");
    if (!again.outcome.ok) throw new Error("복제 실패");
    expect(again.outcome.record.fileName).not.toBe(copy.outcome.record.fileName);
    const folder = await vault.createCategory("", "다른 곳");
    const moved = await vault.copyNote("", original.fileName, folder.path);
    if (!moved.outcome.ok) throw new Error("복사 실패");
    expect(moved.outcome.record.title).toBe("원본");
    expect(moved.outcome.record.categoryPath).toBe(folder.path);
  });
});

describe("트리 순서", () => {
  const childTitles = async (path = ""): Promise<string[]> => {
    const tree = await vault.tree();
    const walk = (category: Awaited<ReturnType<VaultSession["tree"]>>): Awaited<ReturnType<VaultSession["tree"]>> | null => {
      if (category.path === path) return category;
      for (const child of category.children) if (child.kind === "category") { const hit = walk(child); if (hit !== null) return hit; }
      return null;
    };
    return (walk(tree)?.children ?? []).map((child) => child.title);
  };

  it("새로 만든 것은 맨 끝에 붙고, 정한 순서대로 폴더와 노트를 섞어 보이며, 순서에 없는 것은 뒤에 붙는다", async () => {
    await vault.createCategory("", "나 폴더");
    await vault.createCategory("", "가 폴더");
    const b = await vault.createNote("", "나 노트");
    const a = await vault.createNote("", "가 노트");
    if (!a.outcome.ok || !b.outcome.ok) throw new Error("실패");
    expect(await childTitles()).toEqual(["나 폴더", "가 폴더", "나 노트", "가 노트"]);
    await vault.setChildOrder("", [b.outcome.record.fileName, "나-폴더", a.outcome.record.fileName]);
    expect(await childTitles()).toEqual(["나 노트", "나 폴더", "가 노트", "가 폴더"]);
  });

  it("노트 이름을 바꿔도 자리를 지키고, 다른 폴더로 옮기면 예전 폴더 순서에서 빠진다", async () => {
    const folder = await vault.createCategory("", "보관");
    const one = await vault.createNote("", "하나");
    const two = await vault.createNote("", "둘");
    if (!one.outcome.ok || !two.outcome.ok) throw new Error("실패");
    await vault.setChildOrder("", [two.outcome.record.fileName, one.outcome.record.fileName, folder.path]);
    const renamed = await vault.renameNote("", one.outcome.record.fileName, "하나 고침");
    if (!renamed.ok) throw new Error("실패");
    expect(await childTitles()).toEqual(["둘", "하나 고침", "보관"]);
    await vault.moveNote("", two.outcome.record.fileName, folder.path);
    const meta = JSON.parse(await readFile(join(root, "notes", "_category.json"), "utf8")) as { order: string[] };
    expect(meta.order).toEqual([renamed.record.fileName, folder.path]);
  });

  it("붙여 넣은 노트는 새 노트처럼 폴더 맨 아래에 붙여 넣은 순서대로 생긴다", async () => {
    const ga = await vault.createNote("", "가");
    const na = await vault.createNote("", "나");
    if (!ga.outcome.ok || !na.outcome.ok) throw new Error("실패");
    await vault.setChildOrder("", [na.outcome.record.fileName, ga.outcome.record.fileName]);
    await vault.copyNote("", ga.outcome.record.fileName, "");
    expect(await childTitles()).toEqual(["나", "가", "가 (사본)"]);
    // 순서 목록이 아직 없는 폴더에서도 이름순이 아니라 붙여 넣은 순서다
    const folder = await vault.createCategory("", "보관");
    await vault.copyNote("", na.outcome.record.fileName, folder.path);
    await vault.copyNote("", ga.outcome.record.fileName, folder.path);
    expect(await childTitles(folder.path)).toEqual(["나", "가"]);
  });
});

describe("폴더 노트", () => {
  it("만들면 폴더 이름을 제목으로 한 노트가 생기고 트리는 폴더 노트로 알아보며 노트 수에 넣지 않는다", async () => {
    const folder = await vault.createCategory("", "개발 환경");
    await vault.createNote(folder.path, "WSL");
    const created = await vault.createFolderNote(folder.path);
    if (!created.outcome.ok) throw new Error("실패");
    expect(created.outcome.record.title).toBe("개발 환경");
    const tree = await vault.tree();
    const node = tree.children.find((child) => child.kind === "category");
    if (node?.kind !== "category") throw new Error("폴더 없음");
    expect(node.introNoteId).toBe(created.outcome.record.id);
    expect(node.noteCount).toBe(1);
    const again = await vault.createFolderNote(folder.path);
    if (!again.outcome.ok) throw new Error("실패");
    expect(again.outcome.record.id).toBe(created.outcome.record.id);
  });

  it("폴더 이름을 바꾸면 폴더 노트 제목도 바뀌고, 지우면 휴지통으로 가며 지정이 풀린다", async () => {
    const folder = await vault.createCategory("", "옛 이름");
    const created = await vault.createFolderNote(folder.path);
    if (!created.outcome.ok) throw new Error("실패");
    const renamed = await vault.renameCategory(folder.path, "새 이름");
    let tree = await vault.tree();
    let node = tree.children.find((child) => child.kind === "category");
    if (node?.kind !== "category") throw new Error("폴더 없음");
    const intro = node.children.find((child) => child.kind === "note");
    expect(intro?.title).toBe("새 이름");
    await vault.removeFolderNote(renamed.path);
    tree = await vault.tree();
    node = tree.children.find((child) => child.kind === "category");
    if (node?.kind !== "category") throw new Error("폴더 없음");
    expect(node.introNoteId).toBeNull();
    expect(node.children).toHaveLength(0);
  });
});
