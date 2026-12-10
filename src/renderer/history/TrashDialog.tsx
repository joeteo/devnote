import { FileText, Folder, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { TrashEntrySummary } from "@shared/ipc/contract.js";
import { askConfirm } from "../shell/confirm-store.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { restoreTrashed } from "../tree/tree-actions.js";
import { categoryKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { versionName } from "./history-labels.js";
import { useHistoryDialogs } from "./history-store.js";
import { historyText } from "./messages/index.js";
import "./history.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 휴지통 창(설계서 7.3절). 지운 노트·폴더를 원래 위치·지운 때와 함께 보이고 줄마다 복원·완전히 삭제 */
export function TrashDialog() {
  const open = useHistoryDialogs((state) => state.trashOpen);
  return open ? <Trash /> : null;
}

/** "펌웨어 / 드라이버". 지금 트리에 없는 폴더는 경로 조각 그대로 */
function useLocationOf(): (parentPath: string) => string {
  const index = useTreeStore((state) => state.index);
  return useCallback(
    (parentPath: string) => {
      if (parentPath === "") return historyText().topLevel;
      const segments = parentPath.split("/");
      return segments
        .map((segment, at) => {
          const node = index.get(categoryKey(segments.slice(0, at + 1).join("/")));
          return node?.kind === "category" ? node.title : segment;
        })
        .join(" / ");
    },
    [index],
  );
}

function Trash() {
  useRestoreFocus();
  const text = historyText();
  const close = useHistoryDialogs((state) => state.close);
  const [entries, setEntries] = useState<readonly TrashEntrySummary[] | null>(null);
  const locationOf = useLocationOf();

  const reload = useCallback(() => {
    void window.devnote.vault.trashEntries().then(setEntries, (cause: unknown) => reportError(text.trashLoadFailed, cause));
  }, [text]);
  useEffect(reload, [reload]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const restore = async (entry: TrashEntrySummary): Promise<void> => {
    await restoreTrashed([entry.id]);
    reload();
  };

  const remove = async (entry: TrashEntrySummary): Promise<void> => {
    const confirmed = await askConfirm({
      title: text.deleteQuestion(entry.title),
      body: entry.kind === "folder" && entry.noteCount > 0 ? text.deleteFolderBody(entry.noteCount) : text.cannotUndo,
      confirmLabel: text.deletePermanently,
      danger: true,
    });
    if (!confirmed) return;
    try {
      await window.devnote.vault.deleteTrash(entry.id);
      reportNotice({ level: "info", text: text.deleted(entry.title) });
    } catch (cause) {
      reportError(text.deleteFailed, cause);
    }
    reload();
  };

  const emptyAll = async (): Promise<void> => {
    if (entries === null || entries.length === 0) return;
    const confirmed = await askConfirm({
      title: text.emptyQuestion(entries.length),
      body: text.cannotUndo,
      confirmLabel: text.emptyTrash,
      danger: true,
    });
    if (!confirmed) return;
    try {
      for (const entry of entries) await window.devnote.vault.deleteTrash(entry.id);
      reportNotice({ level: "info", text: text.emptied });
    } catch (cause) {
      reportError(text.emptyFailed, cause);
      reload();
      return;
    }
    // 빈 휴지통에는 할 일이 없으므로 닫는다. 결과는 상태바 알림으로 남는다
    close();
  };

  return (
    <div className="history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="history-dialog trash" role="dialog" aria-label={text.trash}>
        <header className="history-header">
          <h2>
            {text.trash}
            <span className="history-header-note">{text.trashRetention}</span>
          </h2>
          <div className="history-header-actions">
            <button type="button" className="trash-empty" disabled={entries === null || entries.length === 0} onClick={() => void emptyAll()}>
              {text.emptyTrash}
            </button>
            <button type="button" className="history-close" aria-label={text.close} title={text.closeTitle} onClick={close}>
              <X size={15} aria-hidden />
            </button>
          </div>
        </header>
        {entries !== null && entries.length === 0 ? (
          <div className="history-empty">
            <Trash2 size={22} aria-hidden />
            <p>{text.trashEmpty}</p>
          </div>
        ) : (
          <ul className="trash-list">
            {(entries ?? []).map((entry) => {
              const Icon = entry.kind === "folder" ? Folder : FileText;
              return (
                <li key={entry.id} className="trash-entry">
                  <Icon size={15} aria-hidden className="trash-entry-icon" />
                  <div className="trash-entry-text">
                    <div className="trash-entry-title">{entry.title}</div>
                    <div className="trash-entry-meta">
                      {locationOf(entry.parentPath)} · {versionName(entry.deletedAt)}
                      {entry.author === "ai" && ` · ${text.deletedByAi}`}
                      {entry.kind === "folder" && entry.noteCount > 0 && ` · ${text.noteCount(entry.noteCount)}`}
                    </div>
                  </div>
                  <div className="trash-entry-actions">
                    <button type="button" className="dialog-button trash-restore" onClick={() => void restore(entry)}>
                      {text.restore}
                    </button>
                    <button type="button" className="trash-delete" aria-label={text.deletePermanently} title={text.deletePermanently} onClick={() => void remove(entry)}>
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
