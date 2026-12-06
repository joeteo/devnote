import { FileText, Folder, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { TrashEntrySummary } from "@shared/ipc/contract.js";
import { askConfirm } from "../shell/confirm-store.js";
import { withObjectParticle } from "@shared/i18n/korean.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { restoreTrashed } from "../tree/tree-actions.js";
import { categoryKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { versionName } from "./history-labels.js";
import { useHistoryDialogs } from "./history-store.js";
import "./history.css";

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
      if (parentPath === "") return "맨 위";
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
  const close = useHistoryDialogs((state) => state.close);
  const [entries, setEntries] = useState<readonly TrashEntrySummary[] | null>(null);
  const locationOf = useLocationOf();

  const reload = useCallback(() => {
    void window.devnote.vault.trashEntries().then(setEntries, (cause: unknown) => reportError("휴지통을 읽지 못했습니다", cause));
  }, []);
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
      title: `${withObjectParticle(`'${entry.title}'`)} 완전히 삭제할까요?`,
      body: entry.kind === "folder" && entry.noteCount > 0 ? `안의 노트 ${entry.noteCount}개도 함께 지워지고, 되살릴 수 없습니다.` : "되살릴 수 없습니다.",
      confirmLabel: "완전히 삭제",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await window.devnote.vault.deleteTrash(entry.id);
      reportNotice({ level: "info", text: `${withObjectParticle(`'${entry.title}'`)} 완전히 삭제했습니다` });
    } catch (cause) {
      reportError("삭제하지 못했습니다", cause);
    }
    reload();
  };

  const emptyAll = async (): Promise<void> => {
    if (entries === null || entries.length === 0) return;
    const confirmed = await askConfirm({
      title: `휴지통의 항목 ${entries.length}개를 모두 완전히 삭제할까요?`,
      body: "되살릴 수 없습니다.",
      confirmLabel: "휴지통 비우기",
      danger: true,
    });
    if (!confirmed) return;
    try {
      for (const entry of entries) await window.devnote.vault.deleteTrash(entry.id);
      reportNotice({ level: "info", text: "휴지통을 비웠습니다" });
    } catch (cause) {
      reportError("휴지통을 다 비우지 못했습니다", cause);
      reload();
      return;
    }
    // 빈 휴지통에는 할 일이 없으므로 닫는다. 결과는 상태바 알림으로 남는다
    close();
  };

  return (
    <div className="history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="history-dialog trash" role="dialog" aria-label="휴지통">
        <header className="history-header">
          <h2>
            휴지통
            <span className="history-header-note">30일이 지나면 지워집니다</span>
          </h2>
          <div className="history-header-actions">
            <button type="button" className="trash-empty" disabled={entries === null || entries.length === 0} onClick={() => void emptyAll()}>
              휴지통 비우기
            </button>
            <button type="button" className="history-close" aria-label="닫기" title="닫기 (Esc)" onClick={close}>
              <X size={15} aria-hidden />
            </button>
          </div>
        </header>
        {entries !== null && entries.length === 0 ? (
          <div className="history-empty">
            <Trash2 size={22} aria-hidden />
            <p>휴지통이 비어 있습니다.</p>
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
                      {entry.author === "ai" && " · AI가 지움"}
                      {entry.kind === "folder" && entry.noteCount > 0 && ` · 노트 ${entry.noteCount}개`}
                    </div>
                  </div>
                  <div className="trash-entry-actions">
                    <button type="button" className="dialog-button trash-restore" onClick={() => void restore(entry)}>
                      복원
                    </button>
                    <button type="button" className="trash-delete" aria-label="완전히 삭제" title="완전히 삭제" onClick={() => void remove(entry)}>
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
