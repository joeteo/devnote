import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVault, type VaultSession } from "@main/vault/index.js";
import { startSearchService, type SearchService } from "@main/search/search-service.js";

let root: string;
let vault: VaultSession;
let search: SearchService;

/** 색인은 변경을 모았다가 따로 반영한다. PC 가 바빠도 되게, 고정 시간 대신 결과가 나올 때까지 기다린다 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const eventually = <T>(read: () => Promise<T>) => expect.poll(read, { timeout: 5000 });
const titles = async (input: string) => (await search.search(input)).map((hit) => hit.title);

async function noteWithBody(categoryPath: string, title: string, body: string): Promise<string> {
  const created = await vault.createNote(categoryPath, title);
  if (!created.outcome.ok) throw new Error("노트를 만들지 못했다");
  const fileName = created.outcome.record.fileName;
  const html = await vault.readNote(categoryPath, fileName);
  await vault.saveNote(categoryPath, fileName, html.replace("</h1>", `</h1><p>${body}</p>`));
  return fileName;
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-search-"));
  vault = await openVault(root, { watch: false, trash: (path) => rm(path, { recursive: true, force: true }) });
  search = startSearchService(vault.layout, { batchDelayMs: 5 });
  vault.onChange((paths) => search.notifyChanged(paths));
  await search.ready;
});

afterEach(async () => {
  await search.close();
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

describe("검색 서비스", () => {
  it("저장하면 바로 찾고, 지우면 빠진다", async () => {
    const fileName = await noteWithBody("", "버스 메모", "클럭타이밍문제");
    await eventually(() => titles("타이밍")).toEqual(["버스 메모"]);
    await vault.trashNote("", fileName);
    await eventually(() => titles("타이밍")).toEqual([]);
  });

  it("이름을 바꾸거나 옮겨도 하나만 남는다", async () => {
    const created = await vault.createCategory("", "하드웨어");
    const fileName = await noteWithBody("", "옛 이름", "레지스터 맵");
    const renamed = await vault.renameNote("", fileName, "새 이름");
    if (!renamed.ok) throw new Error("이름 바꾸기 실패");
    await vault.moveNote("", renamed.record.fileName, created.path);
    await eventually(async () => (await search.search("레지스터")).map((hit) => [hit.title, hit.categoryPath])).toEqual([["새 이름", created.path]]);
  });

  it("카테고리 이름을 바꾸면 카테고리 경로로 찾는 결과도 바뀐다", async () => {
    const created = await vault.createCategory("", "개발환경");
    await noteWithBody(created.path, "WSL", "설치");
    await eventually(() => titles("개발환경")).toEqual(["WSL"]);
    await vault.renameCategory(created.path, "작업 환경 구축");
    await eventually(() => titles("개발환경")).toEqual([]);
    await eventually(() => titles("환경 구축")).toEqual(["WSL"]);
  });

  it("다시 열면 색인을 이어 쓰고, 그사이 밖에서 바뀐 파일만 다시 읽는다", async () => {
    const fileName = await noteWithBody("", "메모", "처음 내용입니다");
    await settle();
    await search.close();
    const file = join(root, "notes", fileName);
    const { readFile } = await import("node:fs/promises");
    await writeFile(file, (await readFile(file, "utf8")).replace("처음 내용입니다", "바뀐 내용입니다"), "utf8");
    search = startSearchService(vault.layout, { batchDelayMs: 5 });
    await search.ready;
    expect(await titles("처음 내용")).toEqual([]);
    expect(await titles("바뀐 내용")).toEqual(["메모"]);
  });

  it("전체 재색인", async () => {
    await noteWithBody("", "하나", "가나다라");
    await settle();
    await search.rebuild();
    expect(await titles("가나다")).toEqual(["하나"]);
  });

  it("백링크", async () => {
    const target = await vault.createNote("", "대상");
    if (!target.outcome.ok) throw new Error("실패");
    await noteWithBody("", "가리키는 노트", `<a href="note://${target.outcome.record.id}">대상</a> 참고`);
    const targetId = target.outcome.record.id;
    await eventually(async () => (await search.backlinks(targetId)).map((note) => note.title)).toEqual(["가리키는 노트"]);
  });
});
