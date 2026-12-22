import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVault, type NoteRecord, type TreeCategory, type TreeNote, type VaultSession } from "@main/vault/index.js";

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-ai-hidden-"));
  vault = await openVault(root, { watch: false });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

async function newNote(categoryPath: string, title: string): Promise<NoteRecord> {
  const created = await vault.createNote(categoryPath, title);
  if (!created.outcome.ok) throw new Error("노트를 만들지 못했다");
  return created.outcome.record;
}

/** 앱이 노트를 숨기는 것과 같은 저장 */
async function hideNote(note: NoteRecord): Promise<void> {
  const html = await vault.readNote(note.categoryPath, note.fileName);
  const saved = await vault.saveNote(note.categoryPath, note.fileName, html.replace("<article", '<article data-ai="hidden"'));
  if (!saved.ok) throw new Error("숨기지 못했다");
}

function entries(category: TreeCategory): (TreeCategory | TreeNote)[] {
  return category.children.flatMap((child) => (child.kind === "note" ? [child] : [child, ...entries(child)]));
}

/** 자기에게 숨김을 켠 항목의 제목 */
async function hiddenTitles(): Promise<string[]> {
  return entries(await vault.tree()).filter((entry) => entry.aiHidden === true).map((entry) => entry.title).sort();
}

describe("AI에게 숨기기 저장", () => {
  it("폴더는 숨겼을 때만 _category.json 에 적고, 이름·순서를 바꿔도 남는다", async () => {
    const created = await vault.createCategory("", "비밀");
    expect(await readFile(join(root, "notes", created.path, "_category.json"), "utf8")).not.toContain("aiHidden");

    await vault.setFolderAiHidden(created.path, true);
    const { path } = await vault.renameCategory(created.path, "새 이름");
    const file = join(root, "notes", path, "_category.json");
    await vault.setChildOrder(path, []);
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ title: "새 이름", aiHidden: true });
    expect(await hiddenTitles()).toEqual(["새 이름"]);

    await vault.setFolderAiHidden(path, false);
    expect(await readFile(file, "utf8")).not.toContain("aiHidden");
    expect(await hiddenTitles()).toEqual([]);
  });

  it("맨 위는 숨길 수 없다", async () => {
    await expect(vault.setFolderAiHidden("", true)).rejects.toThrow();
  });

  it("복사·옮기기·휴지통 복원 뒤에도 숨김이 남는다", async () => {
    const { path } = await vault.createCategory("", "옮길 곳");
    const note = await newNote("", "계정");
    await hideNote(note);
    await vault.copyNote("", note.fileName, path);
    expect(await hiddenTitles()).toEqual(["계정", "계정"]);

    const moved = await vault.moveNote("", note.fileName, path);
    const entry = await vault.trashNote(path, moved.fileName);
    expect(await hiddenTitles()).toEqual(["계정"]);
    await vault.restoreTrashEntry(entry.id);
    expect(await hiddenTitles()).toEqual(["계정", "계정"]);

    await vault.setFolderAiHidden(path, true);
    const folder = await vault.trashCategory(path);
    await vault.restoreTrashEntry(folder.id);
    expect(await hiddenTitles()).toEqual(["계정", "계정", "옮길 곳"]);
  });

  it("지난 버전으로 되돌려도 지금의 숨김 상태를 지킨다", async () => {
    const note = await newNote("", "기록");
    const write = async (text: string, hidden: boolean): Promise<void> => {
      const article = `<article data-id="${note.id}"${hidden ? ' data-ai="hidden"' : ""}><h1>기록</h1><p>${text}</p></article>`;
      expect((await vault.saveNote("", note.fileName, article, "ai")).ok).toBe(true);
    };
    await write("보일 때", false);
    await write("숨겼을 때", true);

    const versions = await vault.versions(note.id);
    const contents = await Promise.all(versions.map(async (version) => ({ id: version.id, html: await vault.readVersion(note.id, version.id) })));
    const restore = async (text: string): Promise<string> => {
      await vault.restoreVersion("", note.fileName, contents.find((item) => item.html.includes(text))?.id ?? "");
      return vault.readNote("", note.fileName);
    };
    const hidden = await restore("보일 때");
    expect(hidden).toContain("보일 때");
    expect(hidden).toContain('data-ai="hidden"');

    await write("다시 보임", false);
    const shown = await restore("숨겼을 때");
    expect(shown).toContain("숨겼을 때");
    expect(shown).not.toContain("data-ai");
  });
});
