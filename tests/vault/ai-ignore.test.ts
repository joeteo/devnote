import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVault, type VaultSession } from "@main/vault/index.js";

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-ai-ignore-"));
  vault = await openVault(root, { watch: false });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

const section = (...lines: string[]): string => ["# DevNote: hidden from AI", ...lines, "# DevNote: end", ""].join("\n");
const ignoreAt = (...segments: string[]): string => join(root, ...segments, ".ignore");
const read = (...segments: string[]): Promise<string> => readFile(ignoreAt(...segments), "utf8");

async function newNote(categoryPath: string, title: string): Promise<string> {
  const created = await vault.createNote(categoryPath, title);
  if (!created.outcome.ok) throw new Error("노트를 만들지 못했다");
  return created.outcome.record.fileName;
}

async function setHidden(categoryPath: string, fileName: string, hidden: boolean): Promise<void> {
  const html = (await vault.readNote(categoryPath, fileName)).replace(' data-ai="hidden"', "");
  const saved = await vault.saveNote(categoryPath, fileName, hidden ? html.replace("<article", '<article data-ai="hidden"') : html);
  if (!saved.ok) throw new Error("숨김을 바꾸지 못했다");
}

/** Vault 전체의 .ignore 경로(Vault 기준) */
async function ignoreFiles(): Promise<string[]> {
  return (await readdir(root, { recursive: true })).filter((path) => path.endsWith(".ignore")).map((path) => path.replaceAll("\\", "/")).sort();
}

describe(".ignore", () => {
  it("숨긴 것이 없으면 하나도 만들지 않는다", async () => {
    await vault.createCategory("", "폴더");
    await newNote("폴더", "노트");
    await vault.tree();
    expect(await ignoreFiles()).toEqual([]);
  });

  it("숨긴 노트가 든 폴더, 숨긴 폴더, .devnote, assets 에 둔다", async () => {
    await vault.createCategory("", "업무");
    await vault.createCategory("", "일기");
    await vault.createCategory("일기", "하위");
    await newNote("업무", "공개");
    await setHidden("업무", await newNote("업무", "계정"), true);
    await setHidden("", await newNote("", "맨 위"), true);
    await vault.setFolderAiHidden("일기", true);
    await vault.tree();

    expect(await ignoreFiles()).toEqual([".devnote/.ignore", "assets/.ignore", "notes/.ignore", "notes/업무/.ignore", "notes/일기/.ignore"]);
    expect(await read("notes", "업무")).toBe(section("/계정.html"));
    expect(await read("notes")).toBe(section("/맨-위.html"));
    expect(await read("notes", "일기")).toBe(section("*"));
    expect(await read(".devnote")).toBe(section("*"));
    expect(await read("assets")).toBe(section("scene.json"));
  });

  it("무시 규칙에서 뜻이 있는 글자는 앞에 \\ 를 붙인다", async () => {
    const fileName = "#1 [초안]{a}!.html";
    const html = await vault.readNote("", await newNote("", "원본"));
    await writeFile(join(root, "notes", fileName), html.replace("<article", '<article data-ai="hidden"'));
    await vault.tree();
    expect(await read("notes")).toBe(section("/\\#1 \\[초안\\]\\{a\\}\\!.html"));
  });

  it("사용자가 쓴 줄은 그대로 두고, 숨김을 풀면 앱의 구간과 빈 파일만 사라진다", async () => {
    await vault.createCategory("", "업무");
    await writeFile(ignoreAt("notes", "업무"), "*.tmp");
    const inFolder = await newNote("업무", "계정");
    const onTop = await newNote("", "맨 위");
    await setHidden("업무", inFolder, true);
    await setHidden("", onTop, true);
    await vault.tree();
    expect(await read("notes", "업무")).toBe(`*.tmp\n${section("/계정.html")}`);

    await setHidden("업무", inFolder, false);
    await setHidden("", onTop, false);
    await vault.tree();
    expect(await ignoreFiles()).toEqual(["notes/업무/.ignore"]);
    expect(await read("notes", "업무")).toBe("*.tmp\n");
  });

  it("이름을 바꾸고 옮기고 지웠다 되살린 것을 따라간다", async () => {
    await vault.createCategory("", "가");
    await vault.createCategory("", "나");
    await setHidden("가", await newNote("가", "옛 이름"), true);
    await vault.tree();

    const renamed = await vault.renameNote("가", "옛-이름.html", "새 이름");
    if (!renamed.ok) throw new Error("이름을 바꾸지 못했다");
    await vault.tree();
    expect(await read("notes", "가")).toBe(section("/새-이름.html"));

    await vault.moveNote("가", "새-이름.html", "나");
    await vault.tree();
    expect(existsSync(ignoreAt("notes", "가"))).toBe(false);
    expect(await read("notes", "나")).toBe(section("/새-이름.html"));

    const entry = await vault.trashNote("나", "새-이름.html");
    await vault.tree();
    expect(await ignoreFiles()).toEqual([]);
    await vault.restoreTrashEntry(entry.id);
    await vault.tree();
    expect(await read("notes", "나")).toBe(section("/새-이름.html"));
  });

  it("숨김을 풀고 바로 옮긴 폴더에 옛 구간이 남지 않는다", async () => {
    await vault.createCategory("", "가");
    await vault.createCategory("", "나");
    await vault.setFolderAiHidden("가", true);
    await vault.tree();
    await vault.setFolderAiHidden("가", false);
    await vault.moveCategory("가", "나");
    await vault.tree();
    expect(await ignoreFiles()).toEqual([]);
  });

  it("앱이 꺼진 동안 남은 구간은 다음에 열 때 치운다", async () => {
    await vault.createCategory("", "가");
    await vault.close();
    await writeFile(ignoreAt("notes", "가"), section("/없는-노트.html"));
    vault = await openVault(root, { watch: false });
    await vault.tree();
    expect(await ignoreFiles()).toEqual([]);
  });

  it("바뀐 것이 없으면 파일을 다시 쓰지 않는다", async () => {
    await setHidden("", await newNote("", "계정"), true);
    await vault.tree();
    const before = (await stat(ignoreAt("notes"))).mtimeMs;
    await newNote("", "다른 노트");
    await vault.tree();
    expect((await stat(ignoreAt("notes"))).mtimeMs).toBe(before);
  });
});

describe(".ignore 와 감시", () => {
  it("앱이 쓴 .ignore 는 바깥 변경으로 알리지 않는다", async () => {
    await vault.close();
    vault = await openVault(root, { watch: true });
    await setHidden("", await newNote("", "계정"), true);
    // 앞의 쓰기가 낸 이벤트가 지나간 뒤부터 본다
    await new Promise((resolve) => setTimeout(resolve, 600));
    const seen: string[] = [];
    vault.onExternalChange((changes) => seen.push(...changes.map((change) => change.path)));
    await vault.tree();
    expect(await read("notes")).toBe(section("/계정.html"));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(seen.filter((path) => path.endsWith(".ignore"))).toEqual([]);
  });
});
