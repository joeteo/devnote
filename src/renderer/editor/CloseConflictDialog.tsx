import { useEffect, useRef } from "react";

export type CloseConflictChoice = "keepMine" | "discardMine" | "cancel";

interface CloseConflictDialogProps {
  readonly title: string;
  readonly onChoose: (choice: CloseConflictChoice) => void;
}

/** 바깥 변경과 부딪힌 노트가 있는 채로 창을 닫을 때 묻는다. */
export function CloseConflictDialog({ title, onChoose }: CloseConflictDialogProps) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), []);

  return (
    <div className="dialog-backdrop">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-conflict-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") onChoose("cancel");
        }}
      >
        <h2 id="close-conflict-title" className="dialog-title">
          '{title}'에 저장되지 않은 내용이 있습니다
        </h2>
        <p className="dialog-body">
          다른 곳에서 이 노트를 수정해서 자동 저장을 멈춘 상태입니다. 닫기 전에 어느 내용을 남길지 선택하세요.
        </p>
        <div className="dialog-actions">
          <button type="button" className="dialog-button" onClick={() => onChoose("cancel")}>
            취소
          </button>
          <button type="button" className="dialog-button" onClick={() => onChoose("discardMine")}>
            저장하지 않고 닫기
          </button>
          <button ref={primary} type="button" className="dialog-button primary" onClick={() => onChoose("keepMine")}>
            내 내용으로 덮어쓰고 닫기
          </button>
        </div>
      </div>
    </div>
  );
}
