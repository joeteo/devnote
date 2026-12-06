import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronRight, ChevronUp, Replace, ReplaceAll, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { findInNoteKey } from "./find-in-note.js";
import { focusEditorNow } from "./focus-now.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { editorText } from "./messages/index.js";

interface FindBarProps {
  readonly editor: Editor;
  /** 처음 채울 말(고른 글자). 다시 열면 바뀐다 */
  readonly initial: string;
  /** Ctrl+F 를 다시 누르면 올라간다. 찾기 칸에 초점을 돌려준다 */
  readonly focusRequest: number;
  /** Ctrl+H 로 열었다. 바꾸기 줄을 펼친다 */
  readonly replacing: boolean;
  readonly onClose: () => void;
}

/** 편집 화면 오른쪽 위의 찾기 줄. Enter 다음, Shift+Enter 이전, Esc 닫기(지금 결과를 고른다). */
export function FindBar({ editor, initial, focusRequest, replacing, onClose }: FindBarProps) {
  const [query, setQuery] = useState(initial);
  const [replaceOpen, setReplaceOpen] = useState(replacing);
  const [replacement, setReplacement] = useState("");
  const replaceRef = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState({ current: -1, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initial !== "") setQuery(initial);
    if (replacing) setReplaceOpen(true);
    // 바꾸기로 열었고 찾을 말이 이미 있으면 바꿀 말 칸으로
    const target = replacing && (initial !== "" || query !== "") ? replaceRef.current : inputRef.current;
    target?.focus();
    target?.select();
    // query 는 열 때의 값만 본다
  }, [focusRequest, initial, replacing]);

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

  /** 바꿀 말 칸: Enter 하나 바꾸기, Ctrl+Alt+Enter 모두 바꾸기(VS Code 와 같다) */
  const onReplaceKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if ((event.ctrlKey || event.metaKey) && event.altKey) editor.commands.replaceAllFindResults(replacement);
      else editor.commands.replaceFindResult(replacement);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const text = editorText();
  const status = query === "" ? "" : count.total === 0 ? text.noResults : text.matchPosition(count.current + 1, count.total);

  return (
    <div className={replaceOpen ? "find-bar replacing" : "find-bar"} role="search" aria-label={text.findInNote}>
      <button
        type="button"
        className="find-toggle"
        aria-label={text.toggleReplace}
        aria-expanded={replaceOpen}
        title={`${text.replace} (${shortcutLabel("Ctrl+H")})`}
        onClick={() => {
          setReplaceOpen((open) => !open);
          requestAnimationFrame(() => replaceRef.current?.focus());
        }}
      >
        <ChevronRight size={14} aria-hidden />
      </button>
      <div className="find-rows">
      <div className="find-row">
      <input
        ref={inputRef}
        type="text"
        aria-label={text.findQuery}
        placeholder={text.findInNote}
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <span className={count.total === 0 && query !== "" ? "find-count none" : "find-count"} aria-live="polite">
        {status}
      </span>
      <button type="button" aria-label={text.previousMatch} title={`${text.previousMatch} (Shift+Enter)`} disabled={count.total === 0} onClick={() => editor.commands.moveFindResult(-1)}>
        <ChevronUp size={15} aria-hidden />
      </button>
      <button type="button" aria-label={text.nextMatch} title={`${text.nextMatch} (Enter)`} disabled={count.total === 0} onClick={() => editor.commands.moveFindResult(1)}>
        <ChevronDown size={15} aria-hidden />
      </button>
      <button type="button" aria-label={text.closeFind} title={`${text.close} (Esc)`} onClick={close}>
        <X size={14} aria-hidden />
      </button>
      </div>
      {replaceOpen && (
        <div className="find-row">
          <input
            ref={replaceRef}
            type="text"
            aria-label={text.replaceWith}
            placeholder={text.replaceWith}
            spellCheck={false}
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={onReplaceKeyDown}
          />
          <button type="button" aria-label={text.replace} title={`${text.replace} (Enter)`} disabled={count.total === 0} onClick={() => editor.commands.replaceFindResult(replacement)}>
            <Replace size={14} aria-hidden />
          </button>
          <button type="button" aria-label={text.replaceAll} title={`${text.replaceAll} (${shortcutLabel("Ctrl+Alt+Enter")})`} disabled={count.total === 0} onClick={() => editor.commands.replaceAllFindResults(replacement)}>
            <ReplaceAll size={14} aria-hidden />
          </button>
        </div>
      )}
      </div>
    </div>
  );
}
