import { useEffect, useRef } from "react";
import { useConfirmStore } from "./confirm-store.js";

/** askConfirm 이 띄우는 확인 창. Enter 는 확인, Esc 는 취소 */
export function ConfirmDialog() {
  const request = useConfirmStore((state) => state.request);
  const answer = useConfirmStore((state) => state.answer);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => primary.current?.focus(), [request]);
  if (request === null || answer === null) return null;

  return (
    <div className="dialog-backdrop confirm" onMouseDown={(event) => event.target === event.currentTarget && answer(false)}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") answer(false);
        }}
      >
        <h2 id="confirm-title" className="dialog-title">
          {request.title}
        </h2>
        {request.body !== undefined && <p className="dialog-body">{request.body}</p>}
        <div className="dialog-actions">
          <button type="button" className="dialog-button" onClick={() => answer(false)}>
            취소
          </button>
          <button ref={primary} type="button" className={request.danger === true ? "dialog-button danger" : "dialog-button primary"} onClick={() => answer(true)}>
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
