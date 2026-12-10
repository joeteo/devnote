import { FileWarning, X } from "lucide-react";
import { useEffect } from "react";
import type { UnreadableNote } from "@shared/search/index.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { categoryKey, findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { copyFixRequest, useUnreadableStore } from "./unreadable-store.js";
import { shellText } from "./messages/index.js";
import "../history/history.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 읽지 못하는 노트 목록. 상태바의 "읽지 못하는 노트 n개" 를 누르면 뜬다 */
export function UnreadableNotesDialog() {
  const open = useUnreadableStore((state) => state.listOpen);
  return open ? <UnreadableList /> : null;
}

function UnreadableList() {
  useRestoreFocus();
  const text = shellText();
  const notes = useUnreadableStore((state) => state.notes);
  const close = useUnreadableStore((state) => state.closeList);
  const index = useTreeStore((state) => state.index);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // 다 고쳐지면 할 일이 없으므로 닫는다
  useEffect(() => {
    if (notes.length === 0) close();
  }, [notes, close]);

  /** "펌웨어 / 드라이버", 맨 위면 "맨 위" */
  const locationOf = (categoryPath: string): string => {
    if (categoryPath === "") return text.topLevel;
    const segments = categoryPath.split("/");
    return segments
      .map((segment, at) => {
        const node = index.get(categoryKey(segments.slice(0, at + 1).join("/")));
        return node?.kind === "category" ? node.title : segment;
      })
      .join(" / ");
  };

  const openNote = (entry: UnreadableNote): void => {
    const note = entry.id === null ? null : findNoteById(index, entry.id);
    if (note === null) return;
    close();
    revealAndOpenNote(note);
  };

  return (
    <div className="history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="history-dialog trash" role="dialog" aria-label={text.unreadableNotes}>
        <header className="history-header">
          <h2>
            {text.unreadableNotes}
            <span className="history-header-note">{text.opensReadOnly}</span>
          </h2>
          <div className="history-header-actions">
            <button type="button" className="trash-empty" onClick={() => copyFixRequest()}>
              {text.copyFixRequest}
            </button>
            <button type="button" className="history-close" aria-label={text.close} title={text.closeWithEsc} onClick={close}>
              <X size={15} aria-hidden />
            </button>
          </div>
        </header>
        <p className="unreadable-intro">
          {text.unreadableIntro}
        </p>
        <ul className="trash-list">
          {notes.map((entry) => (
            <li key={`${entry.categoryPath}/${entry.fileName}`} className="trash-entry">
              <FileWarning size={15} aria-hidden className="trash-entry-icon" />
              <div className="trash-entry-text">
                <div className="trash-entry-title">{entry.title === "" ? entry.fileName : entry.title}</div>
                <div className="trash-entry-meta">{locationOf(entry.categoryPath)}</div>
              </div>
              <div className="trash-entry-actions">
                <button type="button" className="dialog-button" disabled={entry.id === null} onClick={() => openNote(entry)}>
                  {text.open}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
