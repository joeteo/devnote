import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { findInNoteKey } from "./find-in-note.js";
import { focusEditorNow } from "./focus-now.js";

interface FindBarProps {
  readonly editor: Editor;
  /** 처음 채울 말(고른 글자). 다시 열면 바뀐다 */
  readonly initial: string;
  /** Ctrl+F 를 다시 누르면 올라간다. 찾기 칸에 초점을 돌려준다 */
  readonly focusRequest: number;
  readonly onClose: () => void;
}

/** 편집 화면 오른쪽 위의 찾기 줄. Enter 다음, Shift+Enter 이전, Esc 닫기(지금 결과를 고른다). */
export function FindBar({ editor, initial, focusRequest, onClose }: FindBarProps) {
  const [query, setQuery] = useState(initial);
  const [count, setCount] = useState({ current: -1, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initial !== "") setQuery(initial);
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequest, initial]);

  useEffect(() => {
    editor.commands.setFindQuery(query);
  }, [editor, query]);

  // 결과 수를 보이고, 가리키는 결과가 화면에 들어오게 한다
  useEffect(() => {
    let shown = -2;
    const update = (): void => {
      const find = findInNoteKey.getState(editor.state);
      if (find === undefined) return;
      setCount({ current: find.current, total: find.matches.length });
      if (find.current !== shown) {
        shown = find.current;
        editor.view.dom.querySelector(".find-match.current")?.scrollIntoView({ block: "center" });
      }
    };
    update();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor]);

  // 닫히면 칠한 것을 지운다
  useEffect(() => () => void (editor.isDestroyed || editor.commands.setFindQuery("")), [editor]);

  const close = (): void => {
    editor.commands.closeFind();
    onClose();
    focusEditorNow(editor);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      editor.commands.moveFindResult(event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const status = query === "" ? "" : count.total === 0 ? "결과 없음" : `${count.current + 1}/${count.total}`;

  return (
    <div className="find-bar" role="search" aria-label="이 노트에서 찾기">
      <input
        ref={inputRef}
        type="text"
        aria-label="이 노트에서 찾을 말"
        placeholder="이 노트에서 찾기"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <span className={count.total === 0 && query !== "" ? "find-count none" : "find-count"} aria-live="polite">
        {status}
      </span>
      <button type="button" aria-label="이전 결과" title="이전 결과 (Shift+Enter)" disabled={count.total === 0} onClick={() => editor.commands.moveFindResult(-1)}>
        <ChevronUp size={15} aria-hidden />
      </button>
      <button type="button" aria-label="다음 결과" title="다음 결과 (Enter)" disabled={count.total === 0} onClick={() => editor.commands.moveFindResult(1)}>
        <ChevronDown size={15} aria-hidden />
      </button>
      <button type="button" aria-label="찾기 닫기" title="닫기 (Esc)" onClick={close}>
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
