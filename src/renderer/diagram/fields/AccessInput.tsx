import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

interface AccessInputProps {
  readonly label: string;
  readonly value: string;
  readonly suggestions: readonly string[];
  readonly onChange: (value: string) => void;
  /** 글을 넣는다(Enter·고르기·칸 떠나기). 고른 값이면 그 값을 넘긴다 */
  readonly onCommit: (value: string) => void;
  /** Esc: 넣기 전 값으로 */
  readonly onReset: () => void;
  /** 바뀔 때마다 이 칸으로 커서를 옮기고 글을 고른다 */
  readonly focusKey?: number | undefined;
}

/** 직접 치고 추천에서 고르는 칸. 화살표 단추로 목록을 열고 닫는다 */
export function AccessInput({ label, value, suggestions, onChange, onCommit, onReset, focusKey }: AccessInputProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  useEffect(() => {
    if (focusKey === undefined) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusKey]);

  const typed = value.trim().toUpperCase();
  const shown = open ? suggestions.filter((item) => typed === "" || item.startsWith(typed) || suggestions.includes(typed)) : [];

  const pick = (item: string): void => {
    onChange(item);
    setOpen(false);
    onCommit(item);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (shown.length === 0 ? -1 : (current + step + shown.length) % shown.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      const chosen = shown[active];
      if (chosen !== undefined) pick(chosen);
      else {
        setOpen(false);
        onCommit(value);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (open) setOpen(false);
      else {
        onReset();
        inputRef.current?.blur();
      }
    }
  };

  return (
    <span className="diagram-access">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        value={value}
        spellCheck={false}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onBlur={() => {
          setOpen(false);
          onCommit(value);
        }}
        onKeyDown={onKeyDown}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        aria-expanded={open}
        className="diagram-access-toggle"
        // 칸의 초점을 지킨다(누르는 동안 칸을 떠나 넣지 않게)
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          setOpen((current) => !current);
          setActive(-1);
          inputRef.current?.focus();
        }}
      >
        <ChevronDown size={14} aria-hidden />
      </button>
      {shown.length > 0 && (
        <span id={listId} role="listbox" aria-label={label} className="diagram-access-list">
          {shown.map((item, index) => (
            <span
              key={item}
              role="option"
              aria-selected={item === typed}
              className={index === active ? "diagram-access-option active" : "diagram-access-option"}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(item)}
            >
              {item}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
