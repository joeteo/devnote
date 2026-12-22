import { afterEach, describe, expect, it, vi } from "vitest";
import type { TreeCategoryNode } from "@shared/ipc/contract.js";
import { useTreeStore } from "../../src/renderer/tree/tree-store.js";
import { renameCategory } from "../../src/renderer/tree/tree-actions.js";
import { selectOnly } from "../../src/renderer/tree/selection.js";
import { categoryKey } from "../../src/renderer/tree/tree-model.js";

function rootWith(path: string): TreeCategoryNode {
  const folder = { kind: "category", path, title: path, introNoteId: null, noteCount: 0, children: [] };
  return { kind: "category", path: "", title: "", introNoteId: null, noteCount: 0, children: [folder] } as unknown as TreeCategoryNode;
}

describe("트리 다시 읽기", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("읽는 사이 다른 다시 읽기가 끼어들면 그것이 끝나 트리가 새것이 된 뒤에 풀린다", async () => {
    const replies: ((root: TreeCategoryNode) => void)[] = [];
    const tree = () => new Promise<TreeCategoryNode>((resolve) => replies.push(resolve));
    vi.stubGlobal("window", { devnote: { vault: { tree } } });

    const seen: boolean[] = [];
    const first = useTreeStore.getState().reload().then(() => seen.push(useTreeStore.getState().index.has(categoryKey("새-이름"))));
    const second = useTreeStore.getState().reload();
    replies[0]?.(rootWith("옛-이름"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    replies[1]?.(rootWith("새-이름"));
    await Promise.all([first, second]);

    expect(seen).toEqual([true]);
  });

  /** 이름을 바꾸는 동안 감시기가 다시 읽기를 부르는 때마다 고른 폴더가 새 경로로 남는지 본다 */
  async function renameWhileReloading(reloadAt: "before reply" | "after reply"): Promise<ReadonlySet<string>> {
    const store = useTreeStore.getState;
    let current = rootWith("옛-이름");
    const tree = () => new Promise<TreeCategoryNode>((resolve) => setTimeout(() => resolve(current), 5));
    const renameFolder = async () => {
      current = rootWith("새-이름");
      if (reloadAt === "before reply") await store().reload();
      else setTimeout(() => void store().reload(), 2);
      return { path: "새-이름", pathReport: { status: "ok" } };
    };
    vi.stubGlobal("window", { devnote: { vault: { tree, renameCategory: renameFolder } } });
    await store().reload();
    store().setSelection(selectOnly(categoryKey("옛-이름")));
    await renameCategory(rootWith("옛-이름").children[0] as TreeCategoryNode, "새 이름");
    return store().selection.keys;
  }

  it("폴더 이름을 바꾼 뒤 트리를 읽는 사이 다시 읽기가 끼어들어도 그 폴더를 고른 채로 둔다", async () => {
    expect(await renameWhileReloading("after reply")).toEqual(new Set([categoryKey("새-이름")]));
  });

  it("폴더 이름을 바꾸는 답이 오기 전에 트리가 새로 읽혀도 그 폴더를 고른 채로 둔다", async () => {
    expect(await renameWhileReloading("before reply")).toEqual(new Set([categoryKey("새-이름")]));
  });
});
