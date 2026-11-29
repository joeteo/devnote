interface ExternalChangeBarProps {
  readonly onLoadExternal: () => void;
  readonly onKeepMine: () => void;
}

/** 편집 중인 노트가 밖에서 바뀌었을 때 어느 쪽을 남길지 고르게 한다. 고르기 전에는 저장하지 않는다. */
export function ExternalChangeBar({ onLoadExternal, onKeepMine }: ExternalChangeBarProps) {
  return (
    <div className="external-change-bar" role="alert">
      <span>다른 곳에서 이 노트를 수정했습니다. 편집 중인 내용은 아직 저장되지 않았습니다.</span>
      <button type="button" onClick={onLoadExternal}>
        수정된 내용 불러오기
      </button>
      <button type="button" onClick={onKeepMine}>
        내 내용으로 덮어쓰기
      </button>
    </div>
  );
}
