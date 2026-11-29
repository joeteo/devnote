import { FileText, Folder } from "lucide-react";
import type { TreeNode } from "@shared/ipc/contract.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { selectOnly } from "../tree/selection.js";
import { categoryKey, findNoteById, folderOfIntro, introNoteOf } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";

/**
 * 폴더 노트의 글 끝 "이 폴더의 노트"(설계서 8.3절). 문서가 아니다 — 앱이 트리에서 그린다.
 * 저장·내보내기에 들어가지 않는다. 폴더 노트가 아니면 그리지 않는다.
 */
export function FolderContents({ noteId }: { readonly noteId: string }) {
  const index = useTreeStore((state) => state.index);
  const note = findNoteById(index, noteId);
  const folder = note === null ? null : folderOfIntro(index, note);
  if (folder === null) return null;
  const children = folder.children.filter((child) => !(child.kind === "note" && child.id === folder.introNoteId));

  const open = (child: TreeNode): void => {
    if (child.kind === "note") {
      revealAndOpenNote(child);
      return;
    }
    const intro = introNoteOf(child);
    if (intro !== null) {
      revealAndOpenNote(intro);
      return;
    }
    // 폴더 노트가 없는 폴더는 트리에서 펼쳐 골라 둔다
    const tree = useTreeStore.getState();
    tree.reveal(child.path);
    tree.setSelection(selectOnly(categoryKey(child.path)));
  };

  return (
    <section className="folder-contents" aria-label="이 폴더의 노트">
      <div className="folder-contents-inner">
        <h2 className="folder-contents-title">
          이 폴더의 노트 <span>{children.length}</span>
        </h2>
        {children.length === 0 ? (
          <p className="folder-contents-empty">아직 노트가 없습니다.</p>
        ) : (
          children.map((child) => (
            <button key={child.kind === "note" ? child.id : child.path} type="button" className="folder-entry" onClick={() => open(child)}>
              {child.kind === "category" ? <Folder size={13} aria-hidden /> : <FileText size={13} aria-hidden />}
              <span className="folder-entry-title">{child.title}</span>
              {child.kind === "category" && <span className="folder-entry-count">{child.noteCount}</span>}
            </button>
          ))
        )}
      </div>
    </section>
  );
}
