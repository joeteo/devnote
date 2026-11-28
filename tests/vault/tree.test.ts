import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  breadcrumbOf,
  buildTree,
  createNote,
  ensureCategory,
  indexNotesById,
  layoutOf,
  type TreeCategory,
  type VaultLayout,
} from "@main/vault/index.js";

const NOW = "2026-11-28T10:00:00.000Z";

let root: string;
let layout: VaultLayout;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-tree-"));
  layout = layoutOf(root);

  await ensureCategory(layout, "개발환경-구축", "개발환경 구축");
  await ensureCategory(layout, "개발환경-구축/WSL2", "WSL2");
  await ensureCategory(layout, "개발환경-구축/WSL2/심화", "심화");
  await ensureCategory(layout, "개발환경-구축/WSL2/심화/GPU", "GPU");
  await ensureCategory(layout, "펌웨어", "펌웨어");

  await createNote(layout, "개발환경-구축/WSL2", "WSL2 세팅", NOW);
  await createNote(layout, "개발환경-구축/WSL2/심화/GPU", "패스스루 드라이버", NOW);
  await createNote(layout, "개발환경-구축", "Docker 데스크톱", NOW);
  await createNote(layout, "펌웨어", "I2C 버스 복구", NOW);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function categoryAt(parent: TreeCategory, path: string): TreeCategory {
  const found = parent.children.find(
    (child): child is TreeCategory => "category" === child.kind && child.path === path,
  );
  if (undefined === found) throw new Error(`카테고리를 찾지 못했다: ${path}`);
  return found;
}

describe("트리 구성", () => {
  it("루트에서 최상위 카테고리를 돌려준다", async () => {
    const tree = await buildTree(layout);
    const names = tree.children
      .filter((child): child is TreeCategory => "category" === child.kind)
      .map((child) => child.title);
    expect(names).toEqual(["개발환경 구축", "펌웨어"]);
  });

  it("5레벨 깊이까지 내려간다", async () => {
    const tree = await buildTree(layout);
    const level1 = categoryAt(tree, "개발환경-구축");
    const level2 = categoryAt(level1, "개발환경-구축/WSL2");
    const level3 = categoryAt(level2, "개발환경-구축/WSL2/심화");
    const level4 = categoryAt(level3, "개발환경-구축/WSL2/심화/GPU");

    expect(level4.depth).toBe(4);
    expect(level4.title).toBe("GPU");
    expect(level4.children).toHaveLength(1);
  });

  it("폴더명이 아니라 메타의 표시명을 쓴다", async () => {
    const tree = await buildTree(layout);
    expect(categoryAt(tree, "개발환경-구축").title).toBe("개발환경 구축");
  });

  it("노트 수를 하위까지 합산한다", async () => {
    const tree = await buildTree(layout);
    expect(categoryAt(tree, "개발환경-구축").noteCount).toBe(3);
    expect(categoryAt(tree, "펌웨어").noteCount).toBe(1);
    expect(tree.noteCount).toBe(4);
  });

  it("카테고리를 노트보다 앞에 둔다", async () => {
    const tree = await buildTree(layout);
    const level1 = categoryAt(tree, "개발환경-구축");
    expect(level1.children[0]?.kind).toBe("category");
    expect(level1.children[level1.children.length - 1]?.kind).toBe("note");
  });

  it("빈 Vault 도 루트를 돌려준다", async () => {
    const emptyRoot = await mkdtemp(join(tmpdir(), "devnote-empty-"));
    try {
      const tree = await buildTree(layoutOf(emptyRoot));
      expect(tree.children).toEqual([]);
      expect(tree.noteCount).toBe(0);
    } finally {
      await rm(emptyRoot, { recursive: true, force: true });
    }
  });
});

describe("노트 ID 색인", () => {
  it("모든 노트를 ID 로 찾을 수 있다", async () => {
    const tree = await buildTree(layout);
    const index = indexNotesById(tree);

    expect(index.size).toBe(4);
    for (const note of index.values()) {
      expect(note.id).toMatch(/^n_[0-9a-f]{12}$/);
    }
  });

  it("깊은 곳의 노트도 위치를 알려준다", async () => {
    const tree = await buildTree(layout);
    const index = indexNotesById(tree);
    const deep = [...index.values()].find((note) => "패스스루 드라이버" === note.title);

    expect(deep?.categoryPath).toBe("개발환경-구축/WSL2/심화/GPU");
  });
});

describe("브레드크럼", () => {
  it("경로를 표시명 배열로 바꾼다", async () => {
    const tree = await buildTree(layout);
    const trail = breadcrumbOf(tree, "개발환경-구축/WSL2/심화/GPU");
    expect(trail.map((entry) => entry.title)).toEqual([
      "개발환경 구축",
      "WSL2",
      "심화",
      "GPU",
    ]);
  });

  it("루트는 빈 배열이다", async () => {
    const tree = await buildTree(layout);
    expect(breadcrumbOf(tree, "")).toEqual([]);
  });

  it("없는 경로는 아는 데까지만 돌려준다", async () => {
    const tree = await buildTree(layout);
    const trail = breadcrumbOf(tree, "개발환경-구축/없는카테고리/더없음");
    expect(trail.map((entry) => entry.title)).toEqual(["개발환경 구축"]);
  });
});
