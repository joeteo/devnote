import type { Scene } from "@shared/scene/index.js";

/** 편집 안의 되돌리기. 편집 화면을 닫으면 사라진다. 노트의 되돌리기와는 따로다. */
export interface SceneHistory {
  readonly past: readonly Scene[];
  readonly present: Scene;
  readonly future: readonly Scene[];
}

export const startHistory = (scene: Scene): SceneHistory => ({ past: [], present: scene, future: [] });

export function commit(history: SceneHistory, next: Scene): SceneHistory {
  if (next === history.present) return history;
  return { past: [...history.past, history.present], present: next, future: [] };
}

export function undo(history: SceneHistory): SceneHistory {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo(history: SceneHistory): SceneHistory {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest };
}
