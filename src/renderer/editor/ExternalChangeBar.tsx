import { editorText } from "./messages/index.js";

interface ExternalChangeBarProps {
  readonly onLoadExternal: () => void;
  readonly onKeepMine: () => void;
}

/** 편집 중인 노트가 밖에서 바뀌었을 때 어느 쪽을 남길지 고르게 한다. 고르기 전에는 저장하지 않는다. */
export function ExternalChangeBar({ onLoadExternal, onKeepMine }: ExternalChangeBarProps) {
  const text = editorText();
  return (
    <div className="external-change-bar" role="alert">
      <span>{text.externalChangeConflict}</span>
      <button type="button" onClick={onLoadExternal}>
        {text.loadExternalChange}
      </button>
      <button type="button" onClick={onKeepMine}>
        {text.keepMyChanges}
      </button>
    </div>
  );
}
