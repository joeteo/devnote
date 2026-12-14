import { useEffect, useRef } from "react";
import { fileNameOf } from "@shared/vault-model/index.js";
import { editorText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

export type RiskyFileChoice = "open" | "reveal" | "cancel";

interface RiskyFileDialogProps {
  /** 열려는 파일의 전체 경로 */
  readonly path: string;
  readonly onChoose: (choice: RiskyFileChoice) => void;
}

/** 허용 목록 밖의 파일(실행 파일·스크립트·매크로 문서 등)을 열기 전에 묻는다. 초점은 [취소]에 둔다 */
export function RiskyFileDialog({ path, onChoose }: RiskyFileDialogProps) {
  useRestoreFocus();
  const text = editorText();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);

  return (
    <div className="dialog-backdrop">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="risky-file-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") onChoose("cancel");
        }}
      >
        <h2 id="risky-file-title" className="dialog-title">
          {text.riskyFileTitle}
        </h2>
        <p className="dialog-body">
          <strong title={path}>{fileNameOf(path)}</strong>
          <br />
          {text.riskyFileBody}
        </p>
        <div className="dialog-actions">
          <button ref={cancel} type="button" className="dialog-button" onClick={() => onChoose("cancel")}>
            {text.cancel}
          </button>
          <button type="button" className="dialog-button" onClick={() => onChoose("reveal")}>
            {text.revealInFolder}
          </button>
          <button type="button" className="dialog-button primary" onClick={() => onChoose("open")}>
            {text.openFile}
          </button>
        </div>
      </div>
    </div>
  );
}
