import type { TreeNode } from "@shared/ipc/contract.js";
import { setArticleAttribute } from "../editor/article-attribute.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import type { ContextMenuItem } from "../ui/ContextMenu.js";
import { treeText } from "./messages/index.js";
import { isHiddenByFolder, keyOf, type TreeItems, type TreeKey } from "./tree-model.js";
import { useTreeStore } from "./tree-store.js";

/** 노트·폴더를 AI 에게 숨기거나 보인다(설계서 8.5). 저장은 노트의 data-ai, 폴더의 _category.json */
async function setAiHidden(nodes: readonly TreeNode[], hidden: boolean): Promise<void> {
  const text = treeText();
  try {
    try {
      for (const node of nodes) {
        if (node.kind === "category") await window.devnote.vault.setFolderAiHidden(node.path, hidden);
        else await setArticleAttribute(node, "data-ai", hidden ? "hidden" : null);
      }
    } finally {
      await useTreeStore.getState().reload();
    }
    // 열린 노트는 저장이 실패해도 던지지 않는다. 숨지 않은 것을 숨겼다고 알리지 않게 트리로 확인한다
    const { index } = useTreeStore.getState();
    if (nodes.some((node) => (index.get(keyOf(node))?.aiHidden === true) !== hidden)) throw new Error(text.aiHiddenNotSaved);
    reportNotice({ level: "info", text: hidden ? text.hiddenFromAi : text.shownToAi });
  } catch (cause) {
    reportError(text.aiHiddenFailed, cause);
  }
}

/** 트리 우클릭 항목. 하나라도 보이면 숨기기, 모두 숨겼으면 보이기. 위 폴더 때문에 숨은 것은 여기서 풀 수 없어 흐리다 */
export function aiHiddenMenuItem(index: ReadonlyMap<TreeKey, TreeNode>, items: TreeItems): ContextMenuItem {
  const text = treeText();
  const changeable = [...items.categories, ...items.notes].filter((node) => !isHiddenByFolder(index, node));
  const hide = changeable.some((node) => node.aiHidden !== true);
  return {
    label: hide ? text.hideFromAi : text.showToAi,
    disabled: changeable.length === 0,
    run: () => void setAiHidden(changeable, hide),
  };
}
