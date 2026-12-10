import { useEffect, useRef } from "react";
import { editorText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

export type CloseConflictChoice = "keepMine" | "discardMine" | "cancel";

interface CloseConflictDialogProps {
  readonly title: string;
  readonly onChoose: (choice: CloseConflictChoice) => void;
}

/** 바깥 변경과 부딪힌 노트가 있는 채로 창을 닫을 때 묻는다. */
export function CloseConflictDialog({ title, onChoose }: CloseConflictDialogProps) {
  useRestoreFocus();
  const text = editorText();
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
          {text.unsavedChangesTitle(title)}
        </h2>
        <p className="dialog-body">
          {text.closeConflictBody}
        </p>
        <div className="dialog-actions">
          <button type="button" className="dialog-button" onClick={() => onChoose("cancel")}>
            {text.cancel}
          </button>
          <button type="button" className="dialog-button" onClick={() => onChoose("discardMine")}>
            {text.closeWithoutSaving}
          </button>
          <button ref={primary} type="button" className="dialog-button primary" onClick={() => onChoose("keepMine")}>
            {text.keepMineAndClose}
          </button>
        </div>
      </div>
    </div>
  );
}
