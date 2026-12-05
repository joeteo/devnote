import { FileWarning, X } from "lucide-react";
import { useEffect } from "react";
import type { UnreadableNote } from "@shared/search.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { categoryKey, findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { copyFixRequest, useUnreadableStore } from "./unreadable-store.js";
import "../history/history.css";

/** 읽지 못하는 노트 목록. 상태바의 "읽지 못하는 노트 n개" 를 누르면 뜬다 */
export function UnreadableNotesDialog() {
  const open = useUnreadableStore((state) => state.listOpen);
  return open ? <UnreadableList /> : null;
}

function UnreadableList() {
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
    if (categoryPath === "") return "맨 위";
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
      <div className="history-dialog trash" role="dialog" aria-label="읽지 못하는 노트">
        <header className="history-header">
          <h2>
            읽지 못하는 노트
            <span className="history-header-note">읽기 전용으로 열립니다</span>
          </h2>
          <div className="history-header-actions">
            <button type="button" className="trash-empty" onClick={() => copyFixRequest()}>
              AI에게 맡길 문장 복사
            </button>
            <button type="button" className="history-close" aria-label="닫기" title="닫기 (Esc)" onClick={close}>
              <X size={15} aria-hidden />
            </button>
          </div>
        </header>
        <p className="unreadable-intro">
          DevNote 형식에 맞지 않는 부분이 있는 노트입니다. 업데이트한 뒤이거나 파일을 다른 프로그램으로 고쳤을 때 생깁니다. 위 문장을 Claude Code에 붙여 넣으면 지금 형식에 맞게 고칩니다.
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
                  열기
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
