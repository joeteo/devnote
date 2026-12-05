import { useSaveStatusStore, type SaveStatus } from "../editor/save-status-store.js";
import { TriangleAlert, X } from "lucide-react";
import { useNoticeStore } from "./notice-store.js";
import { useUnreadableStore } from "./unreadable-store.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";

/** 하나면 그 노트를 바로 열고, 여럿이면 목록을 띄운다 */
function showUnreadable(): void {
  const { notes, showList } = useUnreadableStore.getState();
  const only = notes.length === 1 ? notes[0] : undefined;
  const note = only?.id === undefined || only.id === null ? null : findNoteById(useTreeStore.getState().index, only.id);
  if (note === null) showList();
  else revealAndOpenNote(note);
}

const timeFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

function SaveStatusText({ status }: { readonly status: SaveStatus }) {
  if (status.kind === "idle") return null;
  if (status.kind === "failed") return <span className="status-notice error">저장하지 못했습니다: {status.detail}</span>;
  return <span className="status-save">저장됨 {timeFormat.format(status.at)}</span>;
}

export function StatusBar() {
  const notice = useNoticeStore((state) => state.notice);
  const clear = useNoticeStore((state) => state.clear);
  const hold = useNoticeStore((state) => state.hold);
  const saveStatus = useSaveStatusStore((state) => state.status);
  const unreadable = useUnreadableStore((state) => state.notes.length);

  if (saveStatus.kind === "idle" && notice === null && unreadable === 0) return null;
  return (
    <footer className="status-bar" role="status">
      {/* 고칠 때까지 남는다(VS Code 의 문제 수처럼) */}
      {unreadable > 0 && (
        <button type="button" className="status-problem" onClick={showUnreadable}>
          <TriangleAlert size={12} aria-hidden />
          읽지 못하는 노트 {unreadable}개
        </button>
      )}
      <SaveStatusText status={saveStatus} />
      {notice !== null && (
        <span className="status-notice-group" onMouseEnter={() => hold(true)} onMouseLeave={() => hold(false)}>
          <span className={`status-notice ${notice.level}`}>{notice.text}</span>
          {notice.action !== undefined && (
            <button type="button" className="status-action" onClick={notice.action.run}>
              {notice.action.label}
            </button>
          )}
          <button type="button" className="status-close" aria-label="알림 닫기" title="닫기" onClick={() => clear(notice)}>
            <X size={12} aria-hidden />
          </button>
        </span>
      )}
    </footer>
  );
}
