import { Search } from "lucide-react";
import { useEffect, useRef, type PointerEvent } from "react";
import { DEFAULT_LEFT_WIDTH, clampLeftWidth, saveLeftWidth } from "./left-width.js";
import { SearchPanel } from "../search/SearchPanel.js";
import { useSearchStore } from "../search/search-store.js";
import { CategoryTree } from "../tree/CategoryTree.js";
import { registerCommand } from "./commands.js";
import { shortcutHint, shortcutLabel } from "../ui/shortcut-label.js";
import { shellText } from "./messages/index.js";

/** 왼쪽 패널: 트리, 또는 모든 노트 검색. 맨 위 "모든 노트에서 찾기" 줄이 검색 입구다. */
interface LeftPanelProps {
  readonly width: number;
  readonly onResize: (width: number) => void;
}

/** 오른쪽 경계를 끌어 폭을 바꾼다. 두 번 누르면 기본 폭 */
function Resizer({ width, onResize }: LeftPanelProps) {
  const text = shellText();
  const start = useRef<{ readonly x: number; readonly width: number } | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (start.current === null) return;
    onResize(clampLeftWidth(start.current.width + event.clientX - start.current.x));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    if (start.current === null) return;
    start.current = null;
    saveLeftWidth(width);
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div
      className="left-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={text.sidebarWidth}
      aria-valuenow={width}
      title={text.resizeHint}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => {
        onResize(DEFAULT_LEFT_WIDTH);
        saveLeftWidth(DEFAULT_LEFT_WIDTH);
      }}
    />
  );
}

export function LeftPanel({ width, onResize }: LeftPanelProps) {
  const text = shellText();
  const searching = useSearchStore((state) => state.open);

  useEffect(
    () =>
      registerCommand({
        id: "search.all",
        title: shellText().searchAllNotes,
        shortcut: "Ctrl+Shift+F",
        run: () => useSearchStore.getState().openPanel(),
      }),
    [],
  );

  return (
    <div className="left-panel">
      <Resizer width={width} onResize={onResize} />
      {searching ? (
        <SearchPanel />
      ) : (
        <button type="button" className="left-search-entry" title={text.searchAllNotesWithShortcut(shortcutLabel("Ctrl+Shift+F"))} onClick={() => useSearchStore.getState().openPanel()}>
          <Search size={13} aria-hidden />
          <span>{text.searchAllNotes}</span>
          <kbd>{shortcutHint("Ctrl+Shift+F")}</kbd>
        </button>
      )}
      {/* 검색하는 동안에도 트리를 내리지 않는다. 펼침·스크롤이 그대로 남는다 */}
      <div className="left-panel-tree" hidden={searching}>
        <CategoryTree />
      </div>
    </div>
  );
}
