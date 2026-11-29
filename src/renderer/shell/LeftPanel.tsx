import { Search } from "lucide-react";
import { useEffect } from "react";
import { SearchPanel } from "../search/SearchPanel.js";
import { useSearchStore } from "../search/search-store.js";
import { CategoryTree } from "../tree/CategoryTree.js";
import { registerCommand } from "./commands.js";

/** 왼쪽 패널: 트리, 또는 모든 노트 검색. 맨 위 "모든 노트에서 찾기" 줄이 검색 입구다. */
export function LeftPanel() {
  const searching = useSearchStore((state) => state.open);

  useEffect(
    () =>
      registerCommand({
        id: "search.all",
        title: "모든 노트에서 찾기",
        shortcut: "Ctrl+Shift+F",
        run: () => useSearchStore.getState().openPanel(),
      }),
    [],
  );

  return (
    <div className="left-panel">
      {searching ? (
        <SearchPanel />
      ) : (
        <button type="button" className="left-search-entry" title="모든 노트에서 찾기 (Ctrl+Shift+F)" onClick={() => useSearchStore.getState().openPanel()}>
          <Search size={13} aria-hidden />
          <span>모든 노트에서 찾기</span>
          <kbd>Ctrl Shift F</kbd>
        </button>
      )}
      {/* 검색하는 동안에도 트리를 내리지 않는다. 펼침·스크롤이 그대로 남는다 */}
      <div className="left-panel-tree" hidden={searching}>
        <CategoryTree />
      </div>
    </div>
  );
}
