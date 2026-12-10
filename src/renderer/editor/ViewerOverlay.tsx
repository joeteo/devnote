import { PenLine, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { editorText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/**
 * 크게 보기 화면의 틀. 이미지와 다이어그램이 같이 쓴다.
 * 어두운 막 위 오른쪽 위에 [편집]과 닫기를 두고, Esc 나 바깥을 누르면 닫는다.
 */
export function ViewerOverlay({
  onClose,
  onEdit,
  children,
}: {
  readonly onClose: () => void;
  readonly onEdit: () => void;
  readonly children: ReactNode;
}) {
  useRestoreFocus();
  const text = editorText();
  const dialogRef = useRef<HTMLDivElement>(null);

  // 보는 동안 친 키가 뒤의 본문에 들어가지 않게 초점을 가져온다
  useEffect(() => dialogRef.current?.focus(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div ref={dialogRef} className="viewer-overlay" role="dialog" aria-label={text.viewLarger} tabIndex={-1} onClick={onClose}>
      <button
        type="button"
        className="viewer-edit"
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
      >
        <PenLine size={15} aria-hidden />
        {text.edit}
      </button>
      <button type="button" className="viewer-close" aria-label={text.close} title={`${text.close} (Esc)`} onClick={onClose}>
        <X size={18} aria-hidden />
      </button>
      {children}
    </div>
  );
}
