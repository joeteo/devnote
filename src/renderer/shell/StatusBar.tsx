import { useNoticeStore } from "./notice-store.js";

export function StatusBar() {
  const notice = useNoticeStore((state) => state.notice);

  return (
    <footer className="status-bar" role="status">
      {notice !== null && <span className={`status-notice ${notice.level}`}>{notice.text}</span>}
    </footer>
  );
}
