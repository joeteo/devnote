import { EditorContent, useEditor } from "@tiptap/react";
import { History, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { NoteVersionSummary } from "@shared/ipc/contract.js";
import { editorExtensions } from "../editor/extensions.js";
import { parseNoteDocument } from "../editor/note-document.js";
import { requestNoteReload } from "../editor/note-reload.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { storedToEditorHtml } from "../editor/schema-bridge.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { AUTHOR_LABEL, dayLabel, timeLabel, versionName } from "./history-labels.js";
import { useHistoryDialogs } from "./history-store.js";
import "./history.css";

/** 버전 기록 창(설계서 7.1절). 왼쪽은 날짜별 버전, 오른쪽은 고른 버전을 노트처럼 그린 읽기 전용 화면 */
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

function VersionHistory({ noteId }: { readonly noteId: string }) {
  const close = useHistoryDialogs((state) => state.close);
  const note = useTreeStore((state) => findNoteById(state.index, noteId));
  const [versions, setVersions] = useState<readonly NoteVersionSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const editor = useEditor({ extensions: editorExtensions({ interactive: true }), editable: false, content: "" });

  useEffect(() => {
    let open = true;
    void flushAllPendingSaves()
      .then(() => window.devnote.vault.versions(noteId))
      .then(
        (list) => {
          if (!open) return;
          setVersions(list);
          setSelectedId(list[0]?.id ?? null);
        },
        (cause: unknown) => reportError("버전 기록을 읽지 못했습니다", cause),
      );
    return () => {
      open = false;
    };
  }, [noteId]);

  useEffect(() => {
    if (selectedId === null || editor === null) return;
    let current = true;
    void window.devnote.vault.readVersion(noteId, selectedId).then(
      (html) => {
        if (!current) return;
        const document = parseNoteDocument(html);
        setPreviewTitle(document?.title ?? "");
        editor.commands.setContent(document === null ? "" : storedToEditorHtml(document.bodyHtml), { emitUpdate: false });
        editor.view.dom.parentElement?.closest(".history-preview")?.scrollTo({ top: 0 });
      },
      (cause: unknown) => reportError("버전을 읽지 못했습니다", cause),
    );
    return () => {
      current = false;
    };
  }, [editor, noteId, selectedId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) close();
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && versions !== null && versions.length > 0) {
        event.preventDefault();
        const at = versions.findIndex((version) => version.id === selectedId);
        const next = versions[Math.min(versions.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))];
        if (next !== undefined) setSelectedId(next.id);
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
        reportNotice({ level: "error", text: `되돌리지 못했습니다: ${reply.violations[0]?.detail ?? "형식 오류"}` });
        return;
      }
      requestNoteReload(noteId, reply.html);
      close();
      reportNotice({ level: "info", text: `${versionName(selected.at)} 버전으로 되돌렸습니다` });
    } catch (cause) {
      reportError("되돌리지 못했습니다", cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
      <div className="history-dialog versions" role="dialog" aria-label="버전 기록">
        <header className="history-header">
          <h2>
            버전 기록
            {note !== null && <span className="history-header-note">{note.title}</span>}
          </h2>
          <button type="button" className="history-close" aria-label="닫기" title="닫기 (Esc)" onClick={close}>
            <X size={15} aria-hidden />
          </button>
        </header>

        {versions !== null && versions.length === 0 ? (
          <div className="history-empty">
            <History size={22} aria-hidden />
            <p>아직 남은 버전이 없습니다.</p>
            <p className="history-empty-hint">편집하는 동안 5분 간격으로, 그리고 노트를 떠날 때 버전이 남습니다. AI나 다른 프로그램이 고치면 고치기 전과 뒤가 남습니다.</p>
          </div>
        ) : (
          <div className="history-body">
            <nav className="history-list" aria-label="버전">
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
                      <span className={`history-author ${version.author}`}>{AUTHOR_LABEL[version.author]}</span>
                    </button>
                  ))}
                </section>
              ))}
            </nav>
            <div className="history-preview">
              <div className="history-preview-page">
                <h1 className="history-preview-title">{previewTitle}</h1>
                <div className="note-body">
                  <EditorContent editor={editor} />
                </div>
              </div>
            </div>
          </div>
        )}

        <footer className="history-footer">
          <span className="history-footer-hint">{selected === undefined ? "" : "지금 내용은 버전으로 남겨 두고 바꿉니다. 제목은 그대로입니다."}</span>
          <button type="button" className="dialog-button primary" disabled={selected === undefined || note === null || busy} onClick={() => void restore()}>
            이 버전으로 되돌리기
          </button>
        </footer>
      </div>
    </div>
  );
}
