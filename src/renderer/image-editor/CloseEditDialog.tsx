import { useEffect, useRef } from "react";

export type CloseEditChoice = "save" | "discard" | "cancel";

/** 이미지를 편집하던 중 창을 닫을 때 묻는다(바꾼 것이 있을 때만) */
export function CloseEditDialog({ onChoose }: { readonly onChoose: (choice: CloseEditChoice) => void }) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), []);

  return (
    <div className="dialog-backdrop">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-edit-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") onChoose("cancel");
        }}
      >
        <h2 id="close-edit-title" className="dialog-title">
          편집한 이미지를 저장할까요?
        </h2>
        <p className="dialog-body">저장하지 않으면 이번에 바꾼 내용이 사라집니다.</p>
        <div className="dialog-actions">
          <button type="button" className="dialog-button" onClick={() => onChoose("cancel")}>
            취소
          </button>
          <button type="button" className="dialog-button" onClick={() => onChoose("discard")}>
            저장하지 않고 닫기
          </button>
          <button ref={primary} type="button" className="dialog-button primary" onClick={() => onChoose("save")}>
            저장하고 닫기
          </button>
        </div>
      </div>
    </div>
  );
}
