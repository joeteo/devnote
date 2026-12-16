import type { Editor } from "@tiptap/core";
import { File, FolderOpen, Globe } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { buildNoteLink, fileLinkHref, fileNameOf, filePathFromInput, parseNoteLink, type NoteId } from "@shared/vault-model/index.js";
import { linkHrefFromInput } from "./link-href.js";
import { applyLink, currentLinkFile, currentLinkHref, currentLinkButton, removeLink, setLinkButton } from "./link-editing.js";
import { absolutePathOfLink, fileLinkFromPath } from "./file-link-status.js";
import type { NoteLinkServices } from "./note-link-services.js";
import { HighlightedTitle } from "./NoteLinkMenu.js";
import { focusEditorNow } from "./focus-now.js";
import { useAnchoredPopover } from "./anchored-popover.js";
import { editorText } from "./messages/index.js";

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

/** 경로를 data-file 로 바꿔 파일 링크를 건다. 글자가 없으면 파일 이름이 글자다 */
async function applyFileLink(editor: Editor, path: string, button: string | null): Promise<void> {
  const file = await fileLinkFromPath(path);
  if (!editor.isDestroyed) applyLink(editor, fileLinkHref(file, ""), fileNameOf(path), file, button);
}

/** 고쳐 쓸 때 입력칸에 미리 넣을 글. 파일 링크는 전체 경로, 바깥 링크는 주소, 노트 링크는 빈 칸 */
function initialQuery(editor: Editor): string {
  const file = currentLinkFile(editor);
  if (file !== null) return absolutePathOfLink(file);
  const href = currentLinkHref(editor);
  return href !== null && parseNoteLink(href) === null ? href : "";
}

/**
 * Ctrl+K 링크 입력창. 주소를 붙이면 그 주소로, 경로를 붙이면 파일 링크로, 글자를 치면 노트를 찾아 노트 링크로 건다.
 * 커서 아래에 뜬다.
 */
export function LinkPopover({ editor, services, onClose }: LinkPopoverProps) {
  const existing = currentLinkHref(editor);
  const [query, setQuery] = useState(() => initialQuery(editor));
  const [button, setButton] = useState(() => currentLinkButton(editor));
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const position = useAnchoredPopover(
    editor,
    () => {
      const coords = editor.view.coordsAtPos(editor.state.selection.from);
      return new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top);
    },
    boxRef,
    380,
    (rect) => ({ left: rect.left, top: rect.bottom + 6 }),
  );

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!boxRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [onClose]);

  const path = filePathFromInput(query);
  const url = path === null ? linkHrefFromInput(query) : null;
  const notes = useMemo(() => (url === null && path === null ? services.search(query) : []), [query, url, path, services]);
  const choices: readonly Choice[] = path !== null
    ? [{ key: "file", href: path, text: fileNameOf(path) }]
    : url !== null
      ? [{ key: "url", href: url, text: query.trim() }]
      : notes.map((note) => ({ key: note.id, href: buildNoteLink(note.id as NoteId), text: note.title }));

  useEffect(() => setActive(0), [query]);

  const choose = (choice: Choice): void => {
    onClose();
    if (choice.key === "file") void applyFileLink(editor, choice.href, button);
    else applyLink(editor, choice.href, choice.text, null, button);
  };

  const pickFile = async (): Promise<void> => {
    const picked = await window.devnote.files.pick();
    if (picked === null) return;
    onClose();
    await applyFileLink(editor, picked, button);
  };

  // 이미 건 링크는 바로 바꾸고, 새 링크는 걸 때 함께 넣는다
  const changeButton = (next: string | null): void => {
    setButton(next);
    if (existing !== null) setLinkButton(editor, editor.state.selection.from, next);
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

  const text = editorText();
  return (
    <div ref={boxRef} className="link-popover" style={position} role="dialog" aria-label={text.link}>
      <div className="link-popover-row">
        <input
          autoFocus
          className="link-popover-input"
          aria-label={text.linkInput}
          placeholder={text.linkPlaceholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="link-popover-pick" aria-label={text.pickFile} title={text.pickFile} onClick={() => void pickFile()}>
          <FolderOpen size={15} aria-hidden />
        </button>
      </div>
      <div role="listbox" aria-label={text.linkTargets} className="link-popover-list">
        {path !== null && (
          <div role="option" aria-selected className="link-menu-item active" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(choices[0] as Choice)}>
            <File size={14} aria-hidden className="link-popover-globe" />
            <span className="link-menu-name">{path}</span>
            <span className="link-menu-trail">{text.addFileLink}</span>
          </div>
        )}
        {url !== null && (
          <div role="option" aria-selected className="link-menu-item active" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(choices[0] as Choice)}>
            <Globe size={14} aria-hidden className="link-popover-globe" />
            <span className="link-menu-name">{url}</span>
            <span className="link-menu-trail">{text.addLink}</span>
          </div>
        )}
        {url === null && path === null &&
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
        {url === null && path === null && notes.length === 0 && <div className="link-menu-empty">{text.noMatchingNotes}</div>}
      </div>
      <div className="link-popover-footer">
        <label className="link-popover-button-style">
          <input type="checkbox" checked={button !== null} onChange={(event) => changeButton(event.target.checked ? (currentLinkButton(editor) ?? "") : null)} />
          {text.showAsButton}
        </label>
        {existing !== null && (
          <button
            type="button"
            onClick={() => {
              onClose();
              removeLink(editor);
            }}
          >
            {text.removeLink}
          </button>
        )}
      </div>
    </div>
  );
}
