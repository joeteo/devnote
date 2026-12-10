import { describe, expect, it } from "vitest";
import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { sortedChildOrder } from "../../src/renderer/tree/tree-sort.js";

function note(title: string, created: string | null, updated: string | null, id = `n_${title}`): TreeNoteNode {
  return { kind: "note", id, title, categoryPath: "", fileName: `${title}.html`, created, updated };
}

function folder(title: string): TreeCategoryNode {
  return { kind: "category", path: title, title, depth: 1, noteCount: 0, introNoteId: null, children: [] };
}

function root(children: readonly TreeNode[], introNoteId: string | null = null): TreeCategoryNode {
  return { kind: "category", path: "", title: "", depth: 0, noteCount: 0, introNoteId, children };
}

const tree = root([
  note("v1.10", "2026-01-03T00:00:00Z", "2026-02-01T00:00:00Z"),
  folder("나중 폴더"),
  note("10장", "2026-01-01T00:00:00Z", "2026-02-03T00:00:00Z"),
  note("v1.2", null, null),
  folder("가 폴더"),
  note("2장", "2026-01-02T00:00:00Z", "2026-02-02T00:00:00Z"),
]);

describe("sortedChildOrder", () => {
  it("제목은 숫자를 숫자로 비교하고, 폴더를 위에 모은다", () => {
    expect(sortedChildOrder(tree, { key: "title", direction: "ascending" }, "ko")).toEqual([
      "가 폴더", "나중 폴더", "2장.html", "10장.html", "v1.2.html", "v1.10.html",
    ]);
  });

  it("제목 역순은 폴더도 거꾸로 둔다", () => {
    expect(sortedChildOrder(tree, { key: "title", direction: "descending" }, "ko")).toEqual([
      "나중 폴더", "가 폴더", "v1.10.html", "v1.2.html", "10장.html", "2장.html",
    ]);
  });

  it("날짜 정렬에서 폴더는 제목순이고, 날짜가 없는 노트는 방향과 상관없이 맨 뒤다", () => {
    expect(sortedChildOrder(tree, { key: "created", direction: "descending" }, "ko")).toEqual([
      "가 폴더", "나중 폴더", "v1.10.html", "2장.html", "10장.html", "v1.2.html",
    ]);
    expect(sortedChildOrder(tree, { key: "updated", direction: "ascending" }, "ko")).toEqual([
      "가 폴더", "나중 폴더", "v1.10.html", "2장.html", "10장.html", "v1.2.html",
    ]);
    expect(sortedChildOrder(tree, { key: "updated", direction: "descending" }, "ko")).toEqual([
      "가 폴더", "나중 폴더", "10장.html", "2장.html", "v1.10.html", "v1.2.html",
    ]);
  });

  it("폴더 노트는 정렬하지 않고 맨 앞에 둔다", () => {
    const withIntro = root([note("나 노트", null, null), note("소개", null, null, "n_intro"), note("가 노트", null, null)], "n_intro");
    expect(sortedChildOrder(withIntro, { key: "title", direction: "ascending" }, "ko")).toEqual(["소개.html", "가 노트.html", "나 노트.html"]);
  });
});
