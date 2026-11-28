import type { TreeKey } from "./tree-model.js";

export interface TreeSelection {
  readonly keys: ReadonlySet<TreeKey>;
  /** 마지막으로 누른 항목. 편집기에 열리는 노트와 새 노트 위치가 이것을 따른다. */
  readonly focus: TreeKey | null;
}

export const EMPTY_SELECTION: TreeSelection = { keys: new Set(), focus: null };

export function selectOnly(key: TreeKey): TreeSelection {
  return { keys: new Set([key]), focus: key };
}

export function selectMany(keys: readonly TreeKey[]): TreeSelection {
  return { keys: new Set(keys), focus: keys[keys.length - 1] ?? null };
}

/** Ctrl+클릭. 넣거나 빼고, 뺀 것이 초점이면 남은 것 중 마지막으로 옮긴다. */
export function toggleKey(selection: TreeSelection, key: TreeKey): TreeSelection {
  const keys = new Set(selection.keys);
  if (!keys.has(key)) {
    keys.add(key);
    return { keys, focus: key };
  }

  keys.delete(key);
  if (selection.focus !== key) return { keys, focus: selection.focus };
  const remaining = [...keys];
  return { keys, focus: remaining[remaining.length - 1] ?? null };
}

/** 트리를 다시 읽은 뒤 사라진 항목을 선택에서 뺀다. */
export function pruneSelection(
  selection: TreeSelection,
  exists: (key: TreeKey) => boolean,
): TreeSelection {
  const keys = new Set([...selection.keys].filter(exists));
  if (keys.size === selection.keys.size) return selection;
  const focus = selection.focus !== null && keys.has(selection.focus) ? selection.focus : null;
  return { keys, focus };
}
