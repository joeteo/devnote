import type { Editor } from "@tiptap/core";
import { Globe } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { buildNoteLink, parseNoteLink, type NoteId } from "@shared/vault-model/index.js";
import { linkHrefFromInput } from "./link-href.js";
import { applyLink, currentLinkHref, removeLink } from "./link-editing.js";
import type { NoteLinkServices } from "./note-link-services.js";
import { HighlightedTitle } from "./NoteLinkMenu.js";
import { focusEditorNow } from "./focus-now.js";

interface LinkPopoverProps {
  readonly editor: Editor;
  readonly services: NoteLinkServices;
  readonly onClose: () => void;
}

interface Choice {
  readonly key: string;
  readonly href: string;
  readonly text: string;
}

/**
 * Ctrl+K 링크 입력창. 주소를 붙이면 그 주소로, 글자를 치면 노트를 찾아 노트 링크로 건다.
 * 커서 아래에 뜬다.
 */
export function LinkPopover({ editor, services, onClose }: LinkPopoverProps) {
  const existing = currentLinkHref(editor);
  const [query, setQuery] = useState(existing !== null && parseNoteLink(existing) === null ? existing : "");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const { from } = editor.state.selection;
    const coords = editor.view.coordsAtPos(from);
    const width = boxRef.current?.getBoundingClientRect().width ?? 380;
    setPosition({ left: Math.max(8, Math.min(coords.left, window.innerWidth - width - 8)), top: coords.bottom + 6 });
  }, [editor]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!boxRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [onClose]);

  const url = linkHrefFromInput(query);
  const notes = useMemo(() => (url === null ? services.search(query) : []), [query, url, services]);
  const choices: readonly Choice[] = url !== null
    ? [{ key: "url", href: url, text: query.trim() }]
    : notes.map((note) => ({ key: note.id, href: buildNoteLink(note.id as NoteId), text: note.title }));

  useEffect(() => setActive(0), [query]);

  const choose = (choice: Choice): void => {
    onClose();
    applyLink(editor, choice.href, choice.text);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      focusEditorNow(editor);
      return;
    }
    if (choices.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + choices.length) % choices.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const choice = choices[active];
      if (choice !== undefined) choose(choice);
    }
  };

  return (
    <div ref={boxRef} className="link-popover" style={position} role="dialog" aria-label="링크">
      <input
        autoFocus
        className="link-popover-input"
        aria-label="링크 주소 또는 노트 제목"
        placeholder="주소를 붙여 넣거나 노트 제목으로 찾습니다"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div role="listbox" aria-label="링크 대상" className="link-popover-list">
        {url !== null && (
          <div role="option" aria-selected className="link-menu-item active" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(choices[0] as Choice)}>
            <Globe size={14} aria-hidden className="link-popover-globe" />
            <span className="link-menu-name">{url}</span>
            <span className="link-menu-trail">링크 걸기</span>
          </div>
        )}
        {url === null &&
          notes.map((note, index) => (
            <div
              key={note.id}
              role="option"
              aria-selected={index === active}
              className={index === active ? "link-menu-item active" : "link-menu-item"}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(choices[index] as Choice)}
            >
              <span className="link-menu-name">
                <HighlightedTitle title={note.title} query={query} />
              </span>
              {note.trail !== "" && <span className="link-menu-trail">{note.trail}</span>}
            </div>
          ))}
        {url === null && notes.length === 0 && <div className="link-menu-empty">맞는 노트가 없습니다</div>}
      </div>
      {existing !== null && (
        <div className="link-popover-footer">
          <button
            type="button"
            onClick={() => {
              onClose();
              removeLink(editor);
            }}
          >
            링크 해제
          </button>
        </div>
      )}
    </div>
  );
}
