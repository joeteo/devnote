import { FileText, Folder } from "lucide-react";
import type { TreeNode } from "@shared/ipc/contract.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { selectOnly } from "../tree/selection.js";
import { categoryKey, findNoteById, folderOfIntro, introNoteOf, noteCountTitle } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { editorText } from "./messages/index.js";

/**
 * 폴더 노트의 글 끝 "이 폴더 안"(설계서 8.3절). 바로 아래 항목(하위 폴더·노트)을 트리 순서로 보인다. 문서가 아니다 — 앱이 트리에서 그린다.
 * 저장·내보내기에 들어가지 않는다. 폴더 노트가 아니면 그리지 않는다.
 */
export function FolderContents({ noteId }: { readonly noteId: string }) {
  const index = useTreeStore((state) => state.index);
  const note = findNoteById(index, noteId);
  const folder = note === null ? null : folderOfIntro(index, note);
  if (folder === null) return null;
  const children = folder.children.filter((child) => !(child.kind === "note" && child.id === folder.introNoteId));
  // 바로 아래만 센다(목록에 보이는 그대로). 폴더와 노트를 나눠 보인다
  const folders = children.filter((child) => child.kind === "category").length;
  const notes = children.length - folders;

  const text = editorText();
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
    <section className="folder-contents" aria-label={text.inThisFolder}>
      <div className="folder-contents-inner">
        <h2 className="folder-contents-title">
          {text.inThisFolder} <span>{[folders > 0 ? text.folderCount(folders) : "", notes > 0 ? text.noteCount(notes) : ""].filter((part) => part !== "").join(" · ")}</span>
        </h2>
        {children.length === 0 ? (
          <p className="folder-contents-empty">{text.emptyFolder}</p>
        ) : (
          children.map((child) => (
            <button key={child.kind === "note" ? child.id : child.path} type="button" className="folder-entry" onClick={() => open(child)}>
              {child.kind === "category" ? <Folder size={13} aria-hidden /> : <FileText size={13} aria-hidden />}
              <span className="folder-entry-title">{child.title}</span>
              {child.kind === "category" && (
                <span className="folder-entry-count" title={noteCountTitle(child.noteCount)}>
                  {child.noteCount}
                </span>
              )}
            </button>
          ))
        )}
      </div>
    </section>
  );
}
