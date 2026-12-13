import { createDocument } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { EditorContent, useEditor } from "@tiptap/react";
import { Diff, History, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NoteVersionSummary } from "@shared/ipc/contract.js";
import { editorExtensions } from "../editor/extensions.js";
import { parseNoteDocument, type NoteDocument } from "../editor/note-document.js";
import { requestNoteReload } from "../editor/note-reload.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { storedToEditorHtml } from "../editor/schema-bridge.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { authorLabel, dayLabel, timeLabel, versionName } from "./history-labels.js";
import { historyText } from "./messages/index.js";
import { useHistoryDialogs } from "./history-store.js";
import { diffNotes, diffText, type NoteDiff, type TextPart } from "./note-diff.js";
import { showVersionDiff, VersionDiffView } from "./version-diff-view.js";
import "./history.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 버전 기록 창(설계서 7.1절). 왼쪽은 날짜별 버전, 오른쪽은 고른 항목에서 바뀐 곳을 칠해 노트처럼 그린 읽기 전용 화면 */
export function VersionHistoryDialog() {
  const noteId = useHistoryDialogs((state) => state.versionsOf);
  return noteId === null ? null : <VersionHistory key={noteId} noteId={noteId} />;
}

interface DayGroup {
  readonly day: string;
  readonly versions: readonly NoteVersionSummary[];
}

function groupByDay(versions: readonly NoteVersionSummary[]): readonly DayGroup[] {
  const groups: { day: string; versions: NoteVersionSummary[] }[] = [];
  for (const version of versions) {
    const day = dayLabel(version.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.versions.push(version);
    else groups.push({ day, versions: [version] });
  }
  return groups;
}

/** 목록 맨 위 "지금" 줄의 선택 값. 버전 ID 와 겹치지 않는다 */
const CURRENT = "current";

interface Preview {
  /** 고른 항목의 본문 */
  readonly doc: PmNode;
  /** 고른 항목의 제목 */
  readonly plainTitle: string;
  /** 바로 아래 항목에서 바뀐 제목. 가장 오래된 항목이면 null */
  readonly title: readonly TextPart[] | null;
  /** 바로 아래 항목과의 비교. 가장 오래된 항목이면 null */
  readonly diff: NoteDiff | null;
  /** 제목이나 본문이 바뀌었다 */
  readonly changed: boolean;
  /** 지난 버전에 그림이 있다(이미지 편집은 버전에 남지 않는다는 안내) */
  readonly pastImages: boolean;
}

/** 바뀐 제목을 옛 줄과 새 줄로 나눈다 */
function titleDiffLines(parts: readonly TextPart[]): readonly { readonly kind: "deleted" | "inserted"; readonly parts: readonly TextPart[] }[] {
  return [
    { kind: "deleted", parts: parts.filter((part) => part.kind !== "inserted") },
    { kind: "inserted", parts: parts.filter((part) => part.kind !== "deleted") },
  ];
}

function hasImage(doc: PmNode): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.type.name === "figure") found = true;
    return !found;
  });
  return found;
}

function VersionHistory({ noteId }: { readonly noteId: string }) {
  useRestoreFocus();
  const text = historyText();
  const close = useHistoryDialogs((state) => state.close);
  const note = useTreeStore((state) => findNoteById(state.index, noteId));
  const [versions, setVersions] = useState<readonly NoteVersionSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const showChanges = useHistoryDialogs((state) => state.showChanges);
  const setShowChanges = useHistoryDialogs((state) => state.setShowChanges);
  const editor = useEditor({ extensions: [...editorExtensions({ interactive: true }), VersionDiffView], editable: false, content: "" });
  // 창을 연 동안 읽은 HTML. 버전 하나가 두 비교에 쓰인다
  const htmlCache = useRef(new Map<string, Promise<string>>());
  // 트리가 바뀔 때마다 노트 객체가 새로 생기므로 위치 글자로만 따른다
  const categoryPath = note?.categoryPath ?? null;
  const fileName = note?.fileName ?? null;
  const readHtml = useCallback(
    (id: string): Promise<string> | null => {
      const cached = htmlCache.current.get(id);
      if (cached !== undefined) return cached;
      if (id === CURRENT && (categoryPath === null || fileName === null)) return null;
      const read =
        id === CURRENT && categoryPath !== null && fileName !== null
          ? window.devnote.vault.readNote(categoryPath, fileName)
          : window.devnote.vault.readVersion(noteId, id);
      htmlCache.current.set(id, read);
      read.catch(() => htmlCache.current.delete(id));
      return read;
    },
    [categoryPath, fileName, noteId],
  );

  useEffect(() => {
    let open = true;
    void flushAllPendingSaves()
      .then(() => window.devnote.vault.versions(noteId))
      .then(
        (list) => {
          if (!open) return;
          setVersions(list);
          setSelectedId(CURRENT);
        },
        (cause: unknown) => reportError(text.versionsLoadFailed, cause),
      );
    return () => {
      open = false;
    };
  }, [noteId, text]);

  useEffect(() => {
    if (selectedId === null || editor === null || versions === null) return;
    const ids = [CURRENT, ...versions.map((version) => version.id)];
    const olderId = ids[ids.indexOf(selectedId) + 1];
    const read = readHtml(selectedId);
    if (read === null) return;
    let current = true;
    void Promise.all([read, olderId === undefined ? null : readHtml(olderId)]).then(
      ([newerHtml, olderHtml]) => {
        if (!current) return;
        const newer = parseNoteDocument(newerHtml);
        const older = olderHtml === null ? null : parseNoteDocument(olderHtml);
        const toDoc = (document: NoteDocument | null): PmNode =>
          createDocument(document === null ? "" : storedToEditorHtml(document.bodyHtml), editor.schema);
        const newerDoc = toDoc(newer);
        const diff = older === null || newer === null ? null : diffNotes(toDoc(older), newerDoc);
        const title = older === null ? null : diffText(older.title, newer?.title ?? "");
        setPreview({
          doc: newerDoc,
          plainTitle: newer?.title ?? "",
          title,
          diff,
          changed: diff !== null && (diff.marks.length > 0 || title?.some((part) => part.kind !== "same") === true),
          pastImages: selectedId !== CURRENT && hasImage(newerDoc),
        });
      },
      (cause: unknown) => reportError(text.versionLoadFailed, cause),
    );
    return () => {
      current = false;
    };
  }, [editor, readHtml, selectedId, text, versions]);

  useEffect(() => {
    if (editor === null || preview === null) return;
    showVersionDiff(editor.view, preview.doc, showChanges && preview.changed ? preview.diff : null);
    editor.view.dom.parentElement?.closest(".history-preview")?.scrollTo({ top: 0 });
  }, [editor, preview, showChanges]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) close();
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && versions !== null) {
        event.preventDefault();
        const ids = [CURRENT, ...versions.map((version) => version.id)];
        const at = ids.indexOf(selectedId ?? CURRENT);
        const next = ids[Math.min(ids.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))];
        if (next !== undefined) setSelectedId(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, close, selectedId, versions]);

  const groups = useMemo(() => groupByDay(versions ?? []), [versions]);
  const selected = versions?.find((version) => version.id === selectedId);

  const restore = async (): Promise<void> => {
    if (note === null || selected === undefined || busy) return;
    setBusy(true);
    try {
      await flushAllPendingSaves();
      const reply = await window.devnote.vault.restoreVersion(note.categoryPath, note.fileName, selected.id);
      if (!reply.ok) {
        reportNotice({ level: "error", text: `${text.restoreFailed}: ${reply.violations[0]?.detail ?? text.formatError}` });
        return;
      }
      requestNoteReload(noteId, reply.html);
      close();
      reportNotice({ level: "info", text: text.restored(versionName(selected.at)) });
    } catch (cause) {
      reportError(text.restoreFailed, cause);
    } finally {
      setBusy(false);
    }
  };

  const diffMode = showChanges && preview !== null && preview.diff !== null;
  // 바뀐 곳 보기에서 바뀐 것이 없으면 노트를 그리지 않고 한 줄로 알린다
  const unchanged = diffMode && preview?.changed === false;
  const titleLines = diffMode && preview?.title?.some((part) => part.kind !== "same") === true ? titleDiffLines(preview.title) : null;

  return (
    <div className="history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
      <div className="history-dialog versions" role="dialog" aria-label={text.versionHistory}>
        <header className="history-header">
          <h2>
            {text.versionHistory}
            {note !== null && <span className="history-header-note">{note.title}</span>}
          </h2>
          <button type="button" className="history-close" aria-label={text.close} title={text.closeTitle} onClick={close}>
            <X size={15} aria-hidden />
          </button>
        </header>

        <div className="history-body">
            <nav className="history-list" aria-label={text.versionList}>
              <button
                type="button"
                className={selectedId === CURRENT ? "history-version current selected" : "history-version current"}
                aria-current={selectedId === CURRENT}
                onClick={() => setSelectedId(CURRENT)}
              >
                <span className="history-version-time">{text.currentVersion}</span>
              </button>
              {versions !== null && versions.length === 0 && (
                <div className="history-list-empty">
                  <History size={18} aria-hidden />
                  <p>{text.noVersions}</p>
                  <p className="history-empty-hint">{text.noVersionsHint}</p>
                </div>
              )}
              {groups.map((group) => (
                <section key={group.day}>
                  <h3 className="history-day">{group.day}</h3>
                  {group.versions.map((version) => (
                    <button
                      key={version.id}
                      type="button"
                      className={version.id === selectedId ? "history-version selected" : "history-version"}
                      aria-current={version.id === selectedId}
                      onClick={() => setSelectedId(version.id)}
                    >
                      <span className="history-version-time">{timeLabel(version.at)}</span>
                      <span className={`history-author ${version.author}`}>{authorLabel(version.author)}</span>
                    </button>
                  ))}
                </section>
              ))}
            </nav>
            <div className="history-preview-pane">
              {preview !== null && preview.diff !== null && (
                <button
                  type="button"
                  className="history-diff-toggle"
                  aria-pressed={showChanges}
                  aria-label={text.showChanges}
                  title={text.showChanges}
                  onClick={() => setShowChanges(!showChanges)}
                >
                  <Diff size={15} aria-hidden />
                </button>
              )}
              <div className="history-preview">
                <div className="history-preview-page">
                  {unchanged && (
                    <p className="history-preview-notice">{selectedId === CURRENT ? text.sameAsLastVersion : text.sameAsPreviousVersion}</p>
                  )}
                  {preview?.pastImages === true && !unchanged && <p className="history-preview-notice">{text.imageEditsNotKept}</p>}
                  <h1 className="history-preview-title" hidden={unchanged}>
                    {titleLines === null
                      ? preview?.plainTitle
                      : titleLines.map((line) => (
                          <span key={line.kind} className={`diff-title-line diff-block-${line.kind}`}>
                            {line.parts.map((part, index) =>
                              part.kind === "same" ? part.text : (
                                <span key={index} className={`diff-${part.kind}`}>
                                  {part.text}
                                </span>
                              ),
                            )}
                          </span>
                        ))}
                  </h1>
                  <div className="note-body" hidden={unchanged}>
                    <EditorContent editor={editor} />
                  </div>
                </div>
              </div>
            </div>
          </div>

        <footer className="history-footer">
          <span className="history-footer-hint">{selectedId === CURRENT ? text.currentHint : selected === undefined ? "" : text.restoreHint}</span>
          <button type="button" className="dialog-button primary" disabled={selected === undefined || note === null || busy} onClick={() => void restore()}>
            {text.restoreButton}
          </button>
        </footer>
      </div>
    </div>
  );
}
