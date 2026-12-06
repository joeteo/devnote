import { copyFixRequest } from "../shell/unreadable-store.js";
import { editorText } from "./messages/index.js";

/**
 * 저장 형식에 맞지 않는 노트(업데이트 뒤, 밖에서 직접 고친 파일 등)를 열었을 때. 편집기는 모르는 부분을 버리므로
 * 사용자가 고르기 전에는 읽기 전용으로 두어 저장으로 잃지 않게 한다(설계서 11.3절). AI 에게 고쳐 달라고 할 문장을 복사할 수 있다.
 */
export function UnreadableNoteBar({ note, onEdit }: { readonly note: { readonly id: string; readonly title: string }; readonly onEdit: () => void }) {
  const text = editorText();
  return (
    <div className="unreadable-note-bar" role="alert">
      <span>{text.unreadableNoteBar}</span>
      <button type="button" onClick={() => copyFixRequest(note)}>
        {text.copyFixRequest}
      </button>
      <button type="button" onClick={onEdit}>
        {text.editWithoutUnreadable}
      </button>
    </div>
  );
}
