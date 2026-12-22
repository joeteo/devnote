import type { TreeKey } from "./tree-model.js";

export interface TreeSelection {
  readonly keys: ReadonlySet<TreeKey>;
  /** 마지막으로 누른 항목. 편집기에 열리는 노트와 새 노트 위치가 이것을 따른다. */
  readonly focus: TreeKey | null;
  /** Shift 범위의 시작점. 일반 클릭·Ctrl+클릭한 항목이다(VS Code·탐색기와 같다) */
  readonly anchor: TreeKey | null;
}

export const EMPTY_SELECTION: TreeSelection = { keys: new Set(), focus: null, anchor: null };

export function selectOnly(key: TreeKey): TreeSelection {
  return { keys: new Set([key]), focus: key, anchor: key };
}

export function selectMany(keys: readonly TreeKey[]): TreeSelection {
  const last = keys[keys.length - 1] ?? null;
  return { keys: new Set(keys), focus: last, anchor: last };
}

/** Ctrl+클릭. 넣거나 빼고, 뺀 것이 초점이면 남은 것 중 마지막으로 옮긴다. 누른 항목이 다음 Shift 범위의 시작점이 된다 */
export function toggleKey(selection: TreeSelection, key: TreeKey): TreeSelection {
  const keys = new Set(selection.keys);
  if (!keys.has(key)) {
    keys.add(key);
    return { keys, focus: key, anchor: key };
  }

  keys.delete(key);
  if (selection.focus !== key) return { keys, focus: selection.focus, anchor: key };
  const remaining = [...keys];
  const focus = remaining[remaining.length - 1] ?? null;
  return { keys, focus, anchor: focus === null ? null : key };
}

/**
 * Shift+클릭·Shift+↑↓. 시작점부터 target 까지 보이는 순서(rows)대로 고른다.
 * additive(Ctrl+Shift+클릭)면 이미 고른 것에 더하고, 아니면 그 범위로 바꾼다. 시작점은 그대로 둔다
 */
export function selectRange(selection: TreeSelection, rows: readonly TreeKey[], target: TreeKey, additive = false): TreeSelection {
  const anchor = selection.anchor !== null && rows.includes(selection.anchor) ? selection.anchor : (selection.focus ?? target);
  const from = rows.indexOf(anchor);
  const to = rows.indexOf(target);
  if (from < 0 || to < 0) return selectOnly(target);
  const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
  const keys = new Set(additive ? [...selection.keys, ...range] : range);
  return { keys, focus: target, anchor };
}

/**
 * 꼭 둘을 골랐으면 고른 차례로 [먼저, 나중]. 나중은 마지막으로 누른 항목(focus)이다.
 * Shift 범위는 keys 에 트리 순서로 들어가므로 keys 차례로 가리지 않는다
 */
export function pickedPair(selection: TreeSelection): readonly [TreeKey, TreeKey] | null {
  const second = selection.focus;
  if (selection.keys.size !== 2 || second === null || !selection.keys.has(second)) return null;
  const first = [...selection.keys].find((key) => key !== second);
  return first === undefined ? null : [first, second];
}

/** 항목의 키가 바뀌었을 때(폴더 이름 바꾸기) 같은 항목을 고른 채로 둔다 */
export function mapSelection(selection: TreeSelection, keyFor: (key: TreeKey) => TreeKey): TreeSelection {
  return {
    keys: new Set([...selection.keys].map(keyFor)),
    focus: selection.focus === null ? null : keyFor(selection.focus),
    anchor: selection.anchor === null ? null : keyFor(selection.anchor),
  };
}

/** 트리를 다시 읽은 뒤 사라진 항목을 선택에서 뺀다. */
export function pruneSelection(
  selection: TreeSelection,
  exists: (key: TreeKey) => boolean,
): TreeSelection {
  const keys = new Set([...selection.keys].filter(exists));
  if (keys.size === selection.keys.size) return selection;
  const focus = selection.focus !== null && keys.has(selection.focus) ? selection.focus : null;
  const anchor = selection.anchor !== null && exists(selection.anchor) ? selection.anchor : focus;
  return { keys, focus, anchor };
}
