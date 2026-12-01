import { useEffect, useRef } from "react";

export type CloseEditChoice = "quit" | "cancel";

/**
 * 이미지 편집기가 열린 채 창을 닫으려 할 때 묻는다([완료] 옆의 창 닫기를 잘못 누르는 일을 막는다).
 * 편집기는 나갈 때 저장하는 방식이라, 바꾼 것이 있으면 저장하고 종료한다
 */
export function CloseEditDialog({ changed, onChoose }: { readonly changed: boolean; readonly onChoose: (choice: CloseEditChoice) => void }) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), []);

  return (
    <div className="image-dialog-backdrop">
      <div
        className="image-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-edit-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") onChoose("cancel");
        }}
      >
        <h2 id="close-edit-title">DevNote 를 종료할까요?</h2>
        <p>{changed ? "편집 중인 이미지는 저장하고 종료합니다." : "이미지 편집기가 열려 있습니다."}</p>
        <div className="image-dialog-actions">
          <button type="button" onClick={() => onChoose("cancel")}>
            취소
          </button>
          <button ref={primary} type="button" className="primary" onClick={() => onChoose("quit")}>
            종료
          </button>
        </div>
      </div>
    </div>
  );
}
