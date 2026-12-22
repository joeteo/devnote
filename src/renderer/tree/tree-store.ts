import { create } from "zustand";
import type { TreeCategoryNode, TreeNode } from "@shared/ipc/contract.js";
import { EMPTY_SELECTION, pruneSelection, type TreeSelection } from "./selection.js";
import { ancestorPaths, indexByKey, type TreeEditing, type TreeKey } from "./tree-model.js";

interface TreeState {
  readonly root: TreeCategoryNode | null;
  readonly index: ReadonlyMap<TreeKey, TreeNode>;
  readonly loadError: string | null;
  readonly expanded: ReadonlySet<string>;
  readonly selection: TreeSelection;
  readonly editing: TreeEditing | null;

  /** 읽는 사이 다시 부르면 마지막 것만 싣고, 앞서 부른 쪽도 그것이 끝난 뒤에 풀린다 */
  reload(): Promise<void>;
  toggleExpanded(categoryPath: string): void;
  setExpanded(categoryPath: string, expanded: boolean): void;
  /** 펼친 폴더를 통째로 바꾼다(모두 접기·펼치기) */
  setExpandedFolders(paths: readonly string[]): void;
  /** 그 카테고리가 보이도록 조상을 모두 펼친다. 자기 자신도 펼친다. */
  reveal(categoryPath: string): void;
  setSelection(selection: TreeSelection): void;
  beginEdit(editing: TreeEditing): void;
  endEdit(): void;
}

let latestRequest = 0;
let latestReload: Promise<void> = Promise.resolve();

export const useTreeStore = create<TreeState>()((set, get) => ({
  root: null,
  index: new Map(),
  loadError: null,
  expanded: new Set(),
  selection: EMPTY_SELECTION,
  editing: null,

  reload() {
    const request = ++latestRequest;
    const load = async (): Promise<void> => {
      try {
        const root = await window.devnote.vault.tree();
        if (request !== latestRequest) return latestReload;
        const index = indexByKey(root);
        set({
          root,
          index,
          loadError: null,
          selection: pruneSelection(get().selection, (key) => index.has(key)),
        });
      } catch (cause) {
        if (request !== latestRequest) return latestReload;
        set({ loadError: cause instanceof Error ? cause.message : String(cause) });
      }
    };
    latestReload = load();
    return latestReload;
  },

  toggleExpanded(categoryPath) {
    get().setExpanded(categoryPath, !get().expanded.has(categoryPath));
  },

  setExpandedFolders(paths) {
    set({ expanded: new Set(paths) });
  },

  setExpanded(categoryPath, expanded) {
    const next = new Set(get().expanded);
    if (expanded) next.add(categoryPath);
    else next.delete(categoryPath);
    set({ expanded: next });
  },

  reveal(categoryPath) {
    const next = new Set(get().expanded);
    for (const path of ancestorPaths(categoryPath)) next.add(path);
    set({ expanded: next });
  },

  setSelection: (selection) => set({ selection }),
  beginEdit: (editing) => set({ editing }),
  endEdit: () => set({ editing: null }),
}));
