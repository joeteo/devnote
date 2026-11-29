import { useSaveStatusStore, type SaveStatus } from "../editor/save-status-store.js";
import { useNoticeStore } from "./notice-store.js";

const timeFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

function SaveStatusText({ status }: { readonly status: SaveStatus }) {
  if (status.kind === "idle") return null;
  if (status.kind === "failed") return <span className="status-notice error">저장하지 못했습니다: {status.detail}</span>;
  return <span className="status-save">저장됨 {timeFormat.format(status.at)}</span>;
}

export function StatusBar() {
  const notice = useNoticeStore((state) => state.notice);
  const saveStatus = useSaveStatusStore((state) => state.status);

  if (saveStatus.kind === "idle" && notice === null) return null;
  return (
    <footer className="status-bar" role="status">
      <SaveStatusText status={saveStatus} />
      {notice !== null && <span className={`status-notice ${notice.level}`}>{notice.text}</span>}
      {notice?.action !== undefined && (
        <button type="button" className="status-action" onClick={notice.action.run}>
          {notice.action.label}
        </button>
      )}
    </footer>
  );
}
