import { categoryKey } from "./tree-model.js";
import { useTreeStore } from "./tree-store.js";

/** 펼친 폴더를 이 PC 에 Vault 마다 기억한다(VS Code 처럼 다시 열면 그대로). 화면 상태라 Vault 파일에는 쓰지 않는다 */
const keyOf = (vaultRoot: string): string => `devnote.expanded:${vaultRoot}`;

function load(vaultRoot: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyOf(vaultRoot)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((path): path is string => typeof path === "string") : [];
  } catch {
    return [];
  }
}

/** 트리를 처음 읽으면 기억한 폴더를 펼치고(없어진 폴더는 건너뛴다), 그 뒤로는 바뀔 때마다 적는다. 해제 함수를 돌려준다 */
export function followExpandedFolders(vaultRoot: string): () => void {
  let restored = false;
  const restore = (): void => {
    const tree = useTreeStore.getState();
    if (restored || tree.root === null) return;
    restored = true;
    const saved = load(vaultRoot).filter((path) => tree.index.get(categoryKey(path))?.kind === "category");
    if (saved.length === 0) return;
    // 그사이 다른 곳(직전 노트 열기)이 펼친 것은 그대로 두고 더한다
    for (const path of saved) if (!tree.expanded.has(path)) tree.setExpanded(path, true);
  };
  const stop = useTreeStore.subscribe((state, previous) => {
    restore();
    if (restored && state.expanded !== previous.expanded) localStorage.setItem(keyOf(vaultRoot), JSON.stringify([...state.expanded]));
  });
  restore();
  return stop;
}
