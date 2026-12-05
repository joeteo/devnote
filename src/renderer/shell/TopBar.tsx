import { Settings } from "lucide-react";

interface TopBarProps {
  readonly vaultName: string;
  /** 없으면 설정 단추를 두지 않는다(Vault 를 고르기 전 첫 화면) */
  readonly onOpenSettings?: () => void;
}

/** 앱 상단 바. OS 제목 표시줄을 대신하므로 빈 곳을 끌면 창이 움직인다. 오른쪽 끝은 창 버튼 자리다. */
export function TopBar({ vaultName, onOpenSettings }: TopBarProps) {
  return (
    <header className="top-bar">
      <svg className="top-bar-logo" width="16" height="16" viewBox="0 0 24 24" role="img" aria-label="DevNote">
        <rect width="24" height="24" rx="5" fill="currentColor" />
        <path d="M8 7h5.4L17 10.6V17H8z" fill="none" stroke="var(--panel)" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M13.4 7v3.6H17" fill="none" stroke="var(--panel)" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      <span className="top-bar-vault" title={vaultName}>
        {vaultName}
      </span>
      <span className="top-bar-spacer" />
      {onOpenSettings !== undefined && (
        <button type="button" className="top-bar-button" aria-label="설정" title="설정" onClick={onOpenSettings}>
          <Settings size={15} aria-hidden />
        </button>
      )}
    </header>
  );
}
