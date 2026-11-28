import { useEffect, useRef, type KeyboardEvent } from "react";

interface TreeNameInputProps {
  readonly initialValue: string;
  readonly label: string;
  readonly onCommit: (value: string) => void;
  readonly onCancel: () => void;
}

/** 트리 안에서 이름을 입력받는 칸. Enter·포커스 이탈로 확정, Esc 로 취소한다. */
export function TreeNameInput({ initialValue, label, onCommit, onCancel }: TreeNameInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const settled = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const settle = (commit: boolean): void => {
    if (settled.current) return;
    settled.current = true;
    const value = inputRef.current?.value.trim() ?? "";
    if (commit && value !== "") onCommit(value);
    else onCancel();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation();
    if (event.key === "Enter") settle(true);
    else if (event.key === "Escape") settle(false);
  };

  return (
    <input
      ref={inputRef}
      className="tree-name-input"
      aria-label={label}
      defaultValue={initialValue}
      onKeyDown={onKeyDown}
      onBlur={() => settle(true)}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    />
  );
}
