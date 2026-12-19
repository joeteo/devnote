import { CircleHelp, Settings } from "lucide-react";
import appIcon from "../../../resources/icon.svg";
import { shellText } from "./messages/index.js";

interface TopBarProps {
  readonly vaultName: string;
  /** 없으면 설정 단추를 두지 않는다(Vault 를 고르기 전 첫 화면) */
  readonly onOpenSettings?: () => void;
  /** 없으면 사용법 단추를 두지 않는다. 설정 창의 사용법 분류를 연다 */
  readonly onOpenHelp?: () => void;
}

/** 앱 상단 바. OS 제목 표시줄을 대신하므로 빈 곳을 끌면 창이 움직인다. 오른쪽 끝은 창 버튼 자리다. */
export function TopBar({ vaultName, onOpenSettings, onOpenHelp }: TopBarProps) {
  const text = shellText();
  return (
    <header className="top-bar">
      <img className="top-bar-logo" src={appIcon} width="16" height="16" alt="DevNote" draggable={false} />
      <span className="top-bar-vault" title={vaultName}>
        {vaultName}
      </span>
      <span className="top-bar-spacer" />
      {onOpenHelp !== undefined && (
        <button type="button" className="top-bar-button" aria-label={text.help} title={text.helpWithShortcut} onClick={onOpenHelp}>
          <CircleHelp size={15} aria-hidden />
        </button>
      )}
      {onOpenSettings !== undefined && (
        <button type="button" className="top-bar-button" aria-label={text.settings} title={text.settings} onClick={onOpenSettings}>
          <Settings size={15} aria-hidden />
        </button>
      )}
    </header>
  );
}
