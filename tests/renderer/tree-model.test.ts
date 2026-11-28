import { describe, expect, it } from "vitest";
import type { TreeCategoryNode, TreeNoteNode } from "@shared/ipc/contract.js";
import {
  ancestorPaths,
  buildRows,
  categoryTrail,
  categoryKey,
  deepestLevel,
  findNoteById,
  indexByKey,
  noteKey,
  notesToMove,
  parentPathOf,
} from "../../src/renderer/tree/tree-model.js";

function note(categoryPath: string, fileName: string, id: string): TreeNoteNode {
  return { kind: "note", id, title: fileName, categoryPath, fileName, updated: null };
}

function category(path: string, depth: number, children: TreeCategoryNode["children"]): TreeCategoryNode {
  return { kind: "category", path, title: path.split("/").pop() ?? "", depth, noteCount: 0, children };
}

// 전체 / 개발환경 / WSL2 / 세팅.html,  개발환경 / 도커.html,  루트 / 메모.html
const tree = category("", 0, [
  category("dev", 1, [category("dev/wsl", 2, [note("dev/wsl", "setup.html", "n1")]), note("dev", "docker.html", "n2")]),
  note("", "memo.html", "n3"),
]);

describe("buildRows", () => {
  it("접힌 카테고리의 자식은 나오지 않는다", () => {
    const rows = buildRows(tree, new Set(), null);
    expect(rows.map((row) => row.key)).toEqual([categoryKey("dev"), noteKey("", "memo.html")]);
  });

  it("펼친 카테고리만 따라 내려가고 레벨이 1씩 는다", () => {
    const rows = buildRows(tree, new Set(["dev", "dev/wsl"]), null);
    expect(rows.map((row) => [row.key, row.level])).toEqual([
      [categoryKey("dev"), 0],
      [categoryKey("dev/wsl"), 1],
      [noteKey("dev/wsl", "setup.html"), 2],
      [noteKey("dev", "docker.html"), 1],
      [noteKey("", "memo.html"), 0],
    ]);
    expect(deepestLevel(rows)).toBe(2);
  });

  it("새로 만드는 중이면 부모 바로 아래 첫 자리에 입력 행을 끼운다", () => {
    const rows = buildRows(tree, new Set(["dev"]), { kind: "createNote", parentPath: "dev" });
    expect(rows[1]).toMatchObject({ type: "draft", kind: "note", parentPath: "dev", level: 1 });
  });

  it("루트에 만들면 입력 행이 맨 위에 온다", () => {
    const rows = buildRows(tree, new Set(), { kind: "createCategory", parentPath: "" });
    expect(rows[0]).toMatchObject({ type: "draft", kind: "category", level: 0 });
  });
});

describe("notesToMove", () => {
  const index = indexByKey(tree);
  const setup = noteKey("dev/wsl", "setup.html");
  const docker = noteKey("dev", "docker.html");
  const memo = noteKey("", "memo.html");

  it("끈 노트가 선택에 있으면 선택된 노트 전부를 옮긴다. 카테고리는 뺀다", () => {
    const selected = new Set([setup, memo, categoryKey("dev")]);
    expect(notesToMove(index, selected, setup, "dev").map((item) => item.id)).toEqual(["n1", "n3"]);
  });

  it("끈 노트가 선택 밖이면 그 노트만 옮긴다", () => {
    expect(notesToMove(index, new Set([memo]), docker, "dev/wsl").map((item) => item.id)).toEqual(["n2"]);
  });

  it("이미 대상 카테고리에 있는 노트는 뺀다", () => {
    expect(notesToMove(index, new Set([docker]), docker, "dev")).toEqual([]);
  });
});

describe("경로 도우미", () => {
  it("조상 경로를 위에서부터 나열한다", () => {
    expect(ancestorPaths("a/b/c")).toEqual(["a", "a/b", "a/b/c"]);
    expect(ancestorPaths("")).toEqual([]);
  });

  it("부모 경로를 구한다", () => {
    expect(parentPathOf("a/b/c")).toBe("a/b");
    expect(parentPathOf("a")).toBe("");
  });

  it("노트가 든 카테고리까지의 경로를 위에서부터 준다", () => {
    expect(categoryTrail(indexByKey(tree), "dev/wsl").map((category) => category.path)).toEqual(["dev", "dev/wsl"]);
    expect(categoryTrail(indexByKey(tree), "")).toEqual([]);
  });

  it("ID 로 노트를 찾는다. 이동해도 ID 는 같다", () => {
    expect(findNoteById(indexByKey(tree), "n2")?.fileName).toBe("docker.html");
    expect(findNoteById(indexByKey(tree), "없음")).toBeNull();
  });
});
