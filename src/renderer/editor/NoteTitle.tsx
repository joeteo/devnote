import { useEffect, useRef, useState, type KeyboardEvent } from "react";

interface NoteTitleProps {
  readonly title: string;
  readonly onRename: (title: string) => void;
  readonly onEnter: () => void;
}

/** 본문과 분리된 제목 칸. 확정하면 이름 바꾸기로 저장해 파일명도 함께 바뀐다. */
export function NoteTitle({ title, onRename, onEnter }: NoteTitleProps) {
  const [value, setValue] = useState(title);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setValue(title);
  }, [title]);

  // Enter 로 확정하면 포커스가 본문으로 옮겨 가며 blur 가 한 번 더 온다. 한 번만 확정한다.
  const commit = (): void => {
    if (!editing.current) return;
    editing.current = false;
    const next = value.trim();
    if (next === "" || next === title) {
      setValue(title);
      return;
    }
    onRename(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
      onEnter();
    } else if (event.key === "Escape") {
      editing.current = false;
      setValue(title);
      event.currentTarget.blur();
    }
  };

  return (
    <input
      className="note-title"
      aria-label="노트 제목"
      value={value}
      onFocus={() => {
        editing.current = true;
      }}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
