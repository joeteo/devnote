import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { editorText } from "./messages/index.js";

interface NoteTitleProps {
  readonly title: string;
  /** 방금 만든 노트. 칸을 비우고 커서를 두어 제목을 받는다. */
  readonly untitled: boolean;
  readonly onRename: (title: string) => void;
  readonly onEnter: () => void;
  /** 제목을 받았거나, 비워 둔 채 떠났다. */
  readonly onTitled: () => void;
}

/** 본문과 분리된 제목 칸. 길면 아래 줄로 이어진다. 확정하면 이름 바꾸기로 저장해 파일명도 함께 바뀐다. */
export function NoteTitle({ title, untitled, onRename, onEnter, onTitled }: NoteTitleProps) {
  const [value, setValue] = useState(untitled ? "" : title);
  const editing = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing.current) setValue(untitled ? "" : title);
  }, [title, untitled]);

  useEffect(() => {
    if (untitled) inputRef.current?.focus();
  }, [untitled]);

  // Enter 로 확정하면 포커스가 본문으로 옮겨 가며 blur 가 한 번 더 온다. 한 번만 확정한다.
  const commit = (): void => {
    if (!editing.current) return;
    editing.current = false;
    const next = value.trim();
    if (untitled) onTitled();
    if (next === "" || next === title) {
      setValue(title);
      return;
    }
    onRename(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
      onEnter();
    } else if (event.key === "Escape") {
      editing.current = false;
      setValue(title);
      if (untitled) onTitled();
      event.currentTarget.blur();
    }
  };

  const text = editorText();
  return (
    <textarea
      ref={inputRef}
      rows={1}
      className="note-title"
      aria-label={text.noteTitle}
      placeholder={text.titlePlaceholder}
      value={value}
      onFocus={() => {
        editing.current = true;
      }}
      // 제목은 한 줄 글이다. 붙여 넣은 줄바꿈은 공백으로 받는다
      onChange={(event) => setValue(event.target.value.replace(/[\r\n]+/g, " "))}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
