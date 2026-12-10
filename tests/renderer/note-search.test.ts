import { describe, expect, it } from "vitest";
import type { TreeCategoryNode } from "@shared/ipc/contract.js";
import { searchNotes } from "../../src/renderer/tree/note-search.js";
import { indexByKey } from "../../src/renderer/tree/tree-model.js";

const note = (id: string, title: string, categoryPath: string, updated: string) =>
  ({ kind: "note", id, title, categoryPath, fileName: `${title}.html`, created: null, updated }) as const;

const root: TreeCategoryNode = {
  kind: "category", path: "", title: "", depth: 0, noteCount: 3, introNoteId: null,
  children: [
    {
      kind: "category", path: "docker", title: "Docker", depth: 1, noteCount: 2, introNoteId: null,
      children: [note("n_000000000001", "설치 메모", "docker", "2026-11-01"), note("n_000000000002", "Docker 볼륨 권한", "docker", "2026-11-02")],
    },
    note("n_000000000003", "WSL 과 Docker 통합", "", "2026-11-03"),
  ],
};
const index = indexByKey(root);
const titles = (query: string) => searchNotes(index, query).map((result) => result.note.title);

describe("노트 검색", () => {
  it("제목 앞 일치 → 제목 중간 → 카테고리 이름 순", () => {
    expect(titles("docker")).toEqual(["Docker 볼륨 권한", "WSL 과 Docker 통합", "설치 메모"]);
  });

  it("검색어가 없으면 최근에 고친 순", () => {
    expect(titles("")).toEqual(["WSL 과 Docker 통합", "Docker 볼륨 권한", "설치 메모"]);
  });

  it("카테고리 경로를 함께 준다", () => {
    expect(searchNotes(index, "설치")[0]?.trail).toBe("Docker");
  });
});
