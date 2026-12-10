import { useEffect, useRef } from "react";
import { uiText } from "./messages/index.js";
import { useRestoreFocus } from "./use-restore-focus.js";

export type QuitEditorChoice = "quit" | "cancel";

/**
 * 편집 화면(이미지·다이어그램)이 열린 채 창을 닫으려 할 때 묻는다([완료] 옆의 창 닫기를 잘못 누르는 일을 막는다).
 * 편집 화면은 나갈 때 넣는 방식이라, 종료하면 바꾼 것을 넣고 닫는다. message 는 편집 화면마다 다르다
 */
export function QuitEditorDialog({ message, onChoose }: { readonly message: string; readonly onChoose: (choice: QuitEditorChoice) => void }) {
  useRestoreFocus();
  const text = uiText();
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), []);

  return (
    <div className="dialog-backdrop confirm">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="quit-editor-title"
        onKeyDown={(event) => {
          // 편집 화면의 키(Esc 로 닫기 등)에 닿지 않게 한다
          event.stopPropagation();
          if (event.key === "Escape") onChoose("cancel");
        }}
      >
        <h2 id="quit-editor-title" className="dialog-title">
          {text.quitTitle}
        </h2>
        <p className="dialog-body">{message}</p>
        <div className="dialog-actions">
          <button type="button" className="dialog-button" onClick={() => onChoose("cancel")}>
            {text.cancel}
          </button>
          <button ref={primary} type="button" className="dialog-button primary" onClick={() => onChoose("quit")}>
            {text.quit}
          </button>
        </div>
      </div>
    </div>
  );
}
