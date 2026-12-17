import type { Editor } from "@tiptap/core";
import { ArrowLeft, ChevronRight, File, FolderOpen, Globe } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { HeadingEntry } from "@shared/schema/index.js";
import { buildNoteLink, fileLinkHref, fileNameOf, filePathFromInput, parseNoteLink, type HeadingId, type NoteId } from "@shared/vault-model/index.js";
import { reportNotice } from "../shell/notice-store.js";
import { headingEntriesIn } from "./heading-id.js";
import { headingIdFor, noteHeadings, type NoteHeadings } from "./heading-link-target.js";
import { linkHrefFromInput } from "./link-href.js";
import { applyLink, currentLinkFile, currentLinkHref, currentLinkButton, removeLink, setLinkButton } from "./link-editing.js";
import { absolutePathOfLink, fileLinkFromPath } from "./file-link-status.js";
import type { NoteLinkCandidate, NoteLinkServices } from "./note-link-services.js";
import { HighlightedTitle } from "./NoteLinkMenu.js";
import { focusEditorNow } from "./focus-now.js";
import { useAnchoredPopover } from "./anchored-popover.js";
import { editorText } from "./messages/index.js";

interface LinkPopoverProps {
  readonly editor: Editor;
  readonly services: NoteLinkServices;
  readonly onClose: () => void;
}

/** 목록의 한 줄. 파일·주소는 그 주소로, 노트는 그 노트의 제목 목록으로(제목이 없으면 바로 링크), 제목은 제목 링크로 */
type Row =
  | { readonly kind: "file"; readonly key: string; readonly path: string }
  | { readonly kind: "url"; readonly key: string; readonly url: string; readonly text: string }
  | { readonly kind: "note"; readonly key: string; readonly note: NoteLinkCandidate }
  /** 입력칸이 비었을 때 맨 위 "이 노트의 제목" */
  | { readonly kind: "ownHeadings"; readonly key: string }
  /** 제목 목록의 첫 줄. 노트 링크 */
  | { readonly kind: "noteTop"; readonly key: string; readonly note: LinkTargetNote }
  | { readonly kind: "heading"; readonly key: string; readonly note: LinkTargetNote; readonly index: number; readonly heading: HeadingEntry; readonly disabled: boolean };

interface LinkTargetNote {
  readonly id: string;
  readonly title: string;
}

/** 노트의 제목 목록을 보이는 단계. null 이면 노트 목록 */
interface HeadingStage {
  readonly note: LinkTargetNote;
  readonly data: NoteHeadings;
  /** 노트 목록에서 치던 글. 돌아가면 되살린다 */
  readonly previousQuery: string;
}

function matchesQuery(text: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === "" || text.toLowerCase().includes(needle);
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
  const [stage, setStage] = useState<HeadingStage | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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

  const text = editorText();
  const ownNote: LinkTargetNote = { id: services.currentNoteId, title: services.titleOf(services.currentNoteId) ?? "" };
  const ownHeadings = useMemo(() => headingEntriesIn(editor.state.doc), [editor]);
  const path = stage === null ? filePathFromInput(query) : null;
  const url = stage === null && path === null ? linkHrefFromInput(query) : null;
  const notes = useMemo(() => (stage === null && url === null && path === null ? services.search(query) : []), [stage, query, url, path, services]);
  const headingRows = (note: LinkTargetNote, headings: readonly HeadingEntry[], readOnly: boolean, filter: string): Row[] =>
    headings.flatMap((heading, index) =>
      heading.text !== "" && matchesQuery(heading.text, filter)
        ? [{ kind: "heading" as const, key: `${note.id}-${index}`, note, index, heading, disabled: readOnly && heading.id === null }]
        : [],
    );
  const ownRows = stage === null && url === null && path === null && query.trim() !== "" ? headingRows(ownNote, ownHeadings, !editor.isEditable, query) : [];
  const rows: readonly Row[] =
    stage !== null
      ? [{ kind: "noteTop", key: "top", note: stage.note }, ...headingRows(stage.note, stage.data.headings, stage.data.readOnly, query)]
      : path !== null
        ? [{ kind: "file", key: "file", path }]
        : url !== null
          ? [{ kind: "url", key: "url", url, text: query.trim() }]
          : [
              ...(query.trim() === "" && ownHeadings.some((heading) => heading.text !== "") ? [{ kind: "ownHeadings" as const, key: "own" }] : []),
              ...ownRows,
              ...notes.map((note) => ({ kind: "note" as const, key: note.id, note })),
            ];

  useEffect(() => setActive(0), [query, stage]);

  const link = (href: string, linkText: string): void => {
    onClose();
    applyLink(editor, href, linkText, null, button);
  };

  const openHeadings = (note: LinkTargetNote, data: NoteHeadings): void => {
    setStage({ note, data, previousQuery: query });
    setQuery("");
    inputRef.current?.focus();
  };

  const back = (): void => {
    if (stage === null) return;
    setQuery(stage.previousQuery);
    setStage(null);
    inputRef.current?.focus();
  };

  /** 다른 노트를 고르면 그 노트의 제목 목록으로 간다. 제목이 없으면 노트 링크를 건다 */
  const chooseNote = async (note: NoteLinkCandidate): Promise<void> => {
    const location = services.locate(note.id);
    const data = location === null ? null : await noteHeadings(location).catch(() => null);
    if (data === null || !data.headings.some((heading) => heading.text !== "")) link(buildNoteLink(note.id as NoteId), note.title);
    else openHeadings({ id: note.id, title: note.title }, data);
  };

  /** 제목에 ID 를 주고(없으면) 제목 링크를 건다. 줄 수 없으면 걸지 않고 알린다 */
  const chooseHeading = async (note: LinkTargetNote, index: number, heading: HeadingEntry): Promise<void> => {
    const location = services.locate(note.id);
    const headingId = location === null ? null : await headingIdFor(location, index, heading).catch(() => null);
    if (headingId === null) {
      onClose();
      reportNotice({ level: "info", text: text.headingLinkFailed });
      return;
    }
    const linkText = note.id === services.currentNoteId ? heading.text : text.headingLinkText(note.title, heading.text);
    link(buildNoteLink(note.id as NoteId, headingId as HeadingId), linkText);
  };

  const choose = (row: Row): void => {
    if (row.kind === "file") {
      onClose();
      void applyFileLink(editor, row.path, button);
    } else if (row.kind === "url") link(row.url, row.text);
    else if (row.kind === "note") void chooseNote(row.note);
    else if (row.kind === "ownHeadings") openHeadings(ownNote, { headings: ownHeadings, readOnly: !editor.isEditable });
    else if (row.kind === "noteTop") link(buildNoteLink(row.note.id as NoteId), row.note.title);
    else if (!row.disabled) void chooseHeading(row.note, row.index, row.heading);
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
    if (event.key === "Backspace" && stage !== null && query === "") {
      event.preventDefault();
      back();
      return;
    }
    if (rows.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + rows.length) % rows.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[active];
      if (row !== undefined) choose(row);
    }
  };

  const rowProps = (row: Row, index: number, extraClass = "") => {
    const disabled = row.kind === "heading" && row.disabled;
    const classes = ["link-menu-item", index === active ? "active" : "", disabled ? "disabled" : "", extraClass].filter((name) => name !== "");
    return {
      key: row.key,
      role: "option",
      "aria-selected": index === active,
      "aria-disabled": disabled || undefined,
      className: classes.join(" "),
      // 포인터 밑에 목록이 뜰 때 오는 mouseenter 로는 고르지 않는다(첫 줄이 골라져 있어야 한다)
      onMouseMove: () => setActive(index),
      onMouseDown: (event: { preventDefault(): void }) => event.preventDefault(),
      onClick: () => choose(row),
    };
  };

  const renderRow = (row: Row, index: number) => {
    switch (row.kind) {
      case "file":
        return (
          <div {...rowProps(row, index)}>
            <File size={14} aria-hidden className="link-popover-globe" />
            <span className="link-menu-name">{row.path}</span>
            <span className="link-menu-trail">{text.addFileLink}</span>
          </div>
        );
      case "url":
        return (
          <div {...rowProps(row, index)}>
            <Globe size={14} aria-hidden className="link-popover-globe" />
            <span className="link-menu-name">{row.url}</span>
            <span className="link-menu-trail">{text.addLink}</span>
          </div>
        );
      case "note":
        return (
          <div {...rowProps(row, index)}>
            <span className="link-menu-name">
              <HighlightedTitle title={row.note.title} query={query} />
            </span>
            {row.note.trail !== "" && <span className="link-menu-trail">{row.note.trail}</span>}
          </div>
        );
      case "ownHeadings":
        return (
          <div {...rowProps(row, index)}>
            <span className="link-menu-name">{text.thisNoteHeadings}</span>
            <ChevronRight size={14} aria-hidden className="link-menu-chevron" />
          </div>
        );
      case "noteTop":
        return (
          <div {...rowProps(row, index)}>
            <span className="link-menu-name">{text.noteTop}</span>
          </div>
        );
      case "heading":
        return (
          <div {...rowProps(row, index, `heading-level-${row.heading.level}`)} title={row.disabled ? text.headingLinkReadOnly : undefined}>
            <span className="link-menu-name">
              <HighlightedTitle title={row.heading.text} query={query} />
            </span>
          </div>
        );
    }
  };

  const firstNote = rows.findIndex((row) => row.kind === "note");
  return (
    <div ref={boxRef} className="link-popover" style={position} role="dialog" aria-label={text.link}>
      <div className="link-popover-row">
        {stage !== null && (
          <button type="button" className="link-popover-pick" aria-label={text.backToNotes} title={text.backToNotes} onClick={back}>
            <ArrowLeft size={15} aria-hidden />
          </button>
        )}
        <input
          ref={inputRef}
          autoFocus
          className="link-popover-input"
          aria-label={text.linkInput}
          placeholder={stage === null ? text.linkPlaceholder : text.headingFilterPlaceholder(stage.note.title)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="link-popover-pick" aria-label={text.pickFile} title={text.pickFile} onClick={() => void pickFile()}>
          <FolderOpen size={15} aria-hidden />
        </button>
      </div>
      <div role="listbox" aria-label={text.linkTargets} className="link-popover-list">
        {ownRows.length > 0 && <div className="link-menu-title">{text.thisNoteHeadings}</div>}
        {rows.map((row, index) => (
          <FragmentWithTitle key={row.key} title={index === firstNote && ownRows.length > 0 ? text.notesGroup : null}>
            {renderRow(row, index)}
          </FragmentWithTitle>
        ))}
        {stage === null && url === null && path === null && rows.length === 0 && <div className="link-menu-empty">{text.noMatchingNotes}</div>}
        {stage !== null && rows.length === 1 && query.trim() !== "" && <div className="link-menu-empty">{text.noMatchingHeadings}</div>}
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

/** 묶음 이름(있으면)을 앞에 둔 한 줄 */
function FragmentWithTitle({ title, children }: { readonly title: string | null; readonly children: ReactNode }) {
  return (
    <>
      {title !== null && <div className="link-menu-title">{title}</div>}
      {children}
    </>
  );
}
