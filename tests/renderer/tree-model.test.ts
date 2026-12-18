import { describe, expect, it } from "vitest";
import type { TreeCategoryNode, TreeNoteNode } from "@shared/ipc/contract.js";
import {
  ancestorPaths,
  buildRows,
  categoryTrail,
  DRAFT_KEY,
  categoryKey,
  deepestLevel,
  findNoteById,
  folderPathsUnder,
  hasOpenFolder,
  hasVisibleChildren,
  indexByKey,
  isHiddenByFolder,
  noteKey,
  itemsToMove,
  notesUnder,
  outermostItems,
  parentPathOf,
} from "../../src/renderer/tree/tree-model.js";

function note(categoryPath: string, fileName: string, id: string): TreeNoteNode {
  return { kind: "note", id, title: fileName, categoryPath, fileName, created: null, updated: null };
}

function category(path: string, depth: number, children: TreeCategoryNode["children"]): TreeCategoryNode {
  return { kind: "category", path, title: path.split("/").pop() ?? "", depth, noteCount: 0, introNoteId: null, children };
}

// 전체 / 개발환경 / WSL2 / 세팅.html,  개발환경 / 도커.html,  루트 / 메모.html
const tree = category("", 0, [
  category("dev", 1, [category("dev/wsl", 2, [note("dev/wsl", "setup.html", "n1")]), note("dev", "docker.html", "n2")]),
  note("", "memo.html", "n3"),
]);

describe("isHiddenByFolder", () => {
  it("위 폴더를 숨기면 안의 노트와 하위 폴더가 숨는다. 숨긴 폴더 자신은 아니다", () => {
    const hidden = category("", 0, [{ ...category("a", 1, [category("a/b", 2, [note("a/b", "x.html", "n1")])]), aiHidden: true }, note("", "y.html", "n2")]);
    const index = indexByKey(hidden);
    const hiddenAt = (key: string): boolean => isHiddenByFolder(index, index.get(key)!);
    expect([categoryKey("a"), categoryKey("a/b"), noteKey("a/b", "x.html"), noteKey("", "y.html")].map(hiddenAt)).toEqual([false, true, true, false]);
  });
});

describe("hasVisibleChildren", () => {
  it("노트나 하위 폴더가 있으면 펼칠 것이 있고, 폴더 노트만 있으면 없다", () => {
    expect(hasVisibleChildren(category("a", 1, []))).toBe(false);
    expect(hasVisibleChildren({ ...category("a", 1, [note("a", "intro.html", "n9")]), introNoteId: "n9" })).toBe(false);
    expect(hasVisibleChildren(category("a", 1, [note("a", "x.html", "n8")]))).toBe(true);
    expect(hasVisibleChildren(category("a", 1, [category("a/b", 2, [])]))).toBe(true);
  });
});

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

  it("새로 만드는 중이면 폴더가 생길 자리, 부모의 마지막 줄(펼친 하위 내용 뒤)에 입력 행을 끼운다", () => {
    const rows = buildRows(tree, new Set(["dev", "dev/wsl"]), { kind: "createCategory", parentPath: "dev" });
    expect(rows.map((row) => row.key)).toEqual([
      categoryKey("dev"),
      categoryKey("dev/wsl"),
      noteKey("dev/wsl", "setup.html"),
      noteKey("dev", "docker.html"),
      DRAFT_KEY,
      noteKey("", "memo.html"),
    ]);
    expect(rows[4]).toMatchObject({ type: "draft", parentPath: "dev", level: 1 });
  });

  it("빈 폴더에 만들면 그 폴더 바로 아래에 온다", () => {
    const rows = buildRows(tree, new Set(["dev", "dev/wsl"]), { kind: "createCategory", parentPath: "dev/wsl" });
    expect(rows.map((row) => row.key).slice(0, 4)).toEqual([categoryKey("dev"), categoryKey("dev/wsl"), noteKey("dev/wsl", "setup.html"), DRAFT_KEY]);
    const empty = category("", 0, [category("empty", 1, [])]);
    expect(buildRows(empty, new Set(["empty"]), { kind: "createCategory", parentPath: "empty" })).toMatchObject([{ key: categoryKey("empty") }, { type: "draft", level: 1 }]);
  });

  it("루트에 만들면 입력 행이 맨 끝에 온다", () => {
    const rows = buildRows(tree, new Set(["dev"]), { kind: "createCategory", parentPath: "" });
    expect(rows[rows.length - 1]).toMatchObject({ type: "draft", level: 0 });
  });
});

describe("itemsToMove", () => {
  const index = indexByKey(tree);
  const setup = noteKey("dev/wsl", "setup.html");
  const docker = noteKey("dev", "docker.html");
  const memo = noteKey("", "memo.html");
  const ids = (items: { notes: readonly TreeNoteNode[] }) => items.notes.map((item) => item.id);
  const paths = (items: { categories: readonly TreeCategoryNode[] }) => items.categories.map((item) => item.path);

  it("끈 항목이 선택에 있으면 선택 전부를 옮긴다", () => {
    const selected = new Set([memo, categoryKey("dev/wsl")]);
    const items = itemsToMove(index, selected, memo, "dev");
    expect(ids(items)).toEqual(["n3"]);
    expect(paths(items)).toEqual([]); // dev/wsl 은 이미 dev 바로 아래
  });

  it("끈 항목이 선택 밖이면 그 항목만 옮긴다", () => {
    expect(ids(itemsToMove(index, new Set([memo]), docker, "dev/wsl"))).toEqual(["n2"]);
  });

  it("이미 대상 카테고리에 있는 노트는 뺀다", () => {
    expect(ids(itemsToMove(index, new Set([docker]), docker, "dev"))).toEqual([]);
  });

  it("카테고리를 자기 자신이나 하위로는 옮기지 않는다", () => {
    const dev = categoryKey("dev");
    expect(paths(itemsToMove(index, new Set([dev]), dev, "dev"))).toEqual([]);
    expect(paths(itemsToMove(index, new Set([dev]), dev, "dev/wsl"))).toEqual([]);
    expect(paths(itemsToMove(index, new Set(), categoryKey("dev/wsl"), ""))).toEqual(["dev/wsl"]);
  });
});

describe("outermostItems", () => {
  const index = indexByKey(tree);

  it("선택된 카테고리 안에 든 항목은 뺀다", () => {
    const items = outermostItems(index, [
      categoryKey("dev"),
      categoryKey("dev/wsl"),
      noteKey("dev", "docker.html"),
      noteKey("", "memo.html"),
    ]);
    expect(items.categories.map((item) => item.path)).toEqual(["dev"]);
    expect(items.notes.map((item) => item.id)).toEqual(["n3"]);
  });

  it("루트는 항목이 아니다", () => {
    expect(outermostItems(index, [categoryKey("")]).categories).toEqual([]);
  });

  it("카테고리 아래 노트를 하위까지 모은다", () => {
    const dev = index.get(categoryKey("dev"));
    if (dev?.kind !== "category") throw new Error("카테고리 아님");
    expect(notesUnder(dev).map((item) => item.id)).toEqual(["n1", "n2"]);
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

describe("모두 접기·펼치기", () => {
  it("맨 위 폴더가 펼쳐졌는지만 본다. 접힌 폴더 안의 펼침과 없어진 폴더는 세지 않는다", () => {
    expect(hasOpenFolder(tree, new Set(["dev"]))).toBe(true);
    expect(hasOpenFolder(tree, new Set(["dev/wsl", "지운 폴더"]))).toBe(false);
  });

  it("하위까지 모든 폴더를 준다", () => {
    expect(folderPathsUnder(tree)).toEqual(["dev", "dev/wsl"]);
  });
});
