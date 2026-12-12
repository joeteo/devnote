import { describe, expect, it } from "vitest";
import type { TreeCategoryNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { allFavorite, favoritableNote, movedFavorites, toggledFavorites, visibleFavorites } from "../../src/renderer/favorites/favorites-model.js";
import { indexByKey } from "../../src/renderer/tree/tree-model.js";

function note(categoryPath: string, fileName: string, id: string): TreeNoteNode {
  return { kind: "note", id, title: fileName, categoryPath, fileName, created: null, updated: null };
}

// 루트 / dev(폴더 노트 intro) / setup.html, 루트 / memo.html
const tree: TreeCategoryNode = {
  kind: "category",
  path: "",
  title: "",
  depth: 0,
  noteCount: 0,
  introNoteId: null,
  children: [
    { kind: "category", path: "dev", title: "dev", depth: 1, noteCount: 1, introNoteId: "intro", children: [note("dev", "setup.html", "n1"), note("dev", "intro.html", "intro")] },
    note("", "memo.html", "n2"),
  ],
};
const index = indexByKey(tree);

describe("visibleFavorites", () => {
  it("목록 순서대로, 트리에 없는 노트와 폴더 노트는 뺀다", () => {
    expect(visibleFavorites(["n2", "gone", "intro", "n1"], index).map((shown) => shown.id)).toEqual(["n2", "n1"]);
  });
});

describe("favoritableNote", () => {
  it("일반 노트만 받는다", () => {
    expect(favoritableNote(index, "n1")?.id).toBe("n1");
    expect(favoritableNote(index, "intro")).toBeNull();
    expect(favoritableNote(index, null)).toBeNull();
  });
});

describe("toggledFavorites", () => {
  it("모두 즐겨찾기면 빼고", () => {
    expect(allFavorite(["n1", "n2"], ["n2", "n1"])).toBe(true);
    expect(toggledFavorites(["n1", "n2", "n3"], ["n3", "n1"])).toEqual(["n2"]);
  });

  it("하나라도 아니면 없는 것만 끝에 더한다", () => {
    expect(toggledFavorites(["n1"], ["n2", "n1", "n2"])).toEqual(["n1", "n2"]);
  });
});

describe("movedFavorites", () => {
  it("대상의 앞이나 뒤로 옮긴다", () => {
    expect(movedFavorites(["a", "b", "c"], ["c"], "a", "before")).toEqual(["c", "a", "b"]);
    expect(movedFavorites(["a", "b", "c"], ["a"], "c", "after")).toEqual(["b", "c", "a"]);
    expect(movedFavorites(["a", "b", "c"], ["a"], "b", "after")).toEqual(["b", "a", "c"]);
  });

  it("여러 개는 지금 순서 그대로 함께 옮긴다", () => {
    expect(movedFavorites(["a", "b", "c", "d"], ["d", "b"], "a", "before")).toEqual(["b", "d", "a", "c"]);
  });

  it("대상이 옮길 것 안에 있거나 목록에 없으면 그대로 둔다", () => {
    expect(movedFavorites(["a", "b"], ["a"], "a", "after")).toEqual(["a", "b"]);
    expect(movedFavorites(["a", "b"], ["x"], "a", "before")).toEqual(["a", "b"]);
  });
});
