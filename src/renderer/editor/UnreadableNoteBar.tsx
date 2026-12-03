/**
 * 저장 형식에 맞지 않는 노트(밖에서 직접 고친 파일 등)를 열었을 때. 편집기는 모르는 부분을 버리므로
 * 사용자가 고르기 전에는 읽기 전용으로 두어 저장으로 잃지 않게 한다(설계서 11.3절).
 */
export function UnreadableNoteBar({ onEdit }: { readonly onEdit: () => void }) {
  return (
    <div className="unreadable-note-bar" role="alert">
      <span>이 노트에 DevNote가 읽지 못하는 부분이 있어 읽기 전용으로 열었습니다. 편집하면 그 부분은 빠집니다.</span>
      <button type="button" onClick={onEdit}>
        읽지 못하는 부분을 빼고 편집
      </button>
    </div>
  );
}
