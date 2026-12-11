import { useSaveStatusStore, type SaveStatus } from "../editor/save-status-store.js";
import { CircleArrowDown, TriangleAlert, X } from "lucide-react";
import { formatTime } from "@shared/i18n/index.js";
import { shellText } from "./messages/index.js";
import { useNoticeStore } from "./notice-store.js";
import { useUnreadableStore } from "./unreadable-store.js";
import { useUpdateStore } from "./update-store.js";
import { useSettingsStore } from "./settings-store.js";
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

/** 배율이 100% 가 아닐 때만 오른쪽 끝에 보인다. 누르면 그 배율만 100% 로 */
function ZoomStatus() {
  const text = shellText();
  const appZoom = useSettingsStore((state) => state.app.appZoom);
  const bodyZoom = useSettingsStore((state) => state.app.bodyZoom);
  const reset = (patch: { appZoom?: number; bodyZoom?: number }): void => void useSettingsStore.getState().updateApp(patch);
  if (appZoom === 100 && bodyZoom === 100) return null;
  return (
    <span className="status-zoom">
      {appZoom !== 100 && (
        <button type="button" className="status-zoom-item" title={text.resetToHundred} onClick={() => reset({ appZoom: 100 })}>
          {text.appZoomStatus(appZoom)}
        </button>
      )}
      {bodyZoom !== 100 && (
        <button type="button" className="status-zoom-item" title={text.resetToHundred} onClick={() => reset({ bodyZoom: 100 })}>
          {text.bodyZoomStatus(bodyZoom)}
        </button>
      )}
    </span>
  );
}

function SaveStatusText({ status }: { readonly status: SaveStatus }) {
  if (status.kind === "idle") return null;
  const text = shellText();
  if (status.kind === "failed") return <span className="status-notice error">{text.saveFailed(status.detail)}</span>;
  return <span className="status-save">{text.savedAt(formatTime(status.at))}</span>;
}

export function StatusBar() {
  const text = shellText();
  const notice = useNoticeStore((state) => state.notice);
  const clear = useNoticeStore((state) => state.clear);
  const hold = useNoticeStore((state) => state.hold);
  const saveStatus = useSaveStatusStore((state) => state.status);
  const unreadable = useUnreadableStore((state) => state.notes.length);
  const updateDeferred = useUpdateStore((store) => store.state.kind === "ready" && store.state.deferred);
  const zoomed = useSettingsStore((state) => state.app.appZoom !== 100 || state.app.bodyZoom !== 100);

  if (saveStatus.kind === "idle" && notice === null && unreadable === 0 && !updateDeferred && !zoomed) return null;
  return (
    <footer className="status-bar" role="status">
      {/* 고칠 때까지 남는다(VS Code 의 문제 수처럼) */}
      {unreadable > 0 && (
        <button type="button" className="status-problem" onClick={showUnreadable}>
          <TriangleAlert size={12} aria-hidden />
          {text.unreadableNoteCount(unreadable)}
        </button>
      )}
      {/* 끌 때 설치를 미룬 판. 설치될 때까지 남는다 */}
      {updateDeferred && (
        <button type="button" className="status-update" onClick={() => void useUpdateStore.getState().install()}>
          <CircleArrowDown size={13} aria-hidden />
          {text.installUpdate}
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
          <button type="button" className="status-close" aria-label={text.dismissNotification} title={text.close} onClick={() => clear(notice)}>
            <X size={12} aria-hidden />
          </button>
        </span>
      )}
      <ZoomStatus />
    </footer>
  );
}
