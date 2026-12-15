import { ChevronsDownUp, ChevronsUpDown, FolderPlus, SquarePen, Trash2 } from "lucide-react";
import { useHistoryDialogs } from "../history/history-store.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { treeText } from "./messages/index.js";
import { folderPathsUnder, hasOpenFolder } from "./tree-model.js";
import { useTreeStore } from "./tree-store.js";

const ICON_SIZE = 15;

interface TreeFooterProps {
  readonly onCreateNote: () => void;
  readonly onCreateFolder: () => void;
}

/** 트리 아래 단추 줄: 새 노트·새 폴더·모두 접기(펼치기), 오른쪽 끝에 휴지통 */
export function TreeFooter({ onCreateNote, onCreateFolder }: TreeFooterProps) {
  const text = treeText();
  return (
    <div className="tree-footer">
      <button type="button" className="tree-action" aria-label={text.newNote} title={text.newNoteWithShortcut(shortcutLabel("Ctrl+N"))} onClick={onCreateNote}>
        <SquarePen size={ICON_SIZE} aria-hidden />
      </button>
      <button type="button" className="tree-action" aria-label={text.newFolder} title={text.newFolder} onClick={onCreateFolder}>
        <FolderPlus size={ICON_SIZE} aria-hidden />
      </button>
      <FoldAllButton />
      <button type="button" className="tree-action tree-trash" aria-label={text.trash} title={text.trash} onClick={() => useHistoryDialogs.getState().showTrash()}>
        <Trash2 size={ICON_SIZE} aria-hidden />
      </button>
    </div>
  );
}

/** 펼친 폴더가 하나라도 보이면 모두 접고, 모두 접혀 있으면 하위까지 모두 펼친다 */
function FoldAllButton() {
  const text = treeText();
  const root = useTreeStore((state) => state.root);
  const collapses = useTreeStore((state) => state.root !== null && hasOpenFolder(state.root, state.expanded));
  const hasFolder = root !== null && root.children.some((child) => child.kind === "category");
  const label = collapses ? text.collapseAll : text.expandAll;
  const Icon = collapses ? ChevronsDownUp : ChevronsUpDown;

  const foldAll = (): void => {
    if (root !== null) useTreeStore.getState().setExpandedFolders(collapses ? [] : folderPathsUnder(root));
  };

  return (
    <button type="button" className="tree-action" aria-label={label} title={label} disabled={!hasFolder} onClick={foldAll}>
      <Icon size={ICON_SIZE} aria-hidden />
    </button>
  );
}
