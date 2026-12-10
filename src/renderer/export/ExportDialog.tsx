import { ChevronDown, ChevronRight, FileText, Folder, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ExportFormat, PdfMargin } from "@shared/export.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { outermostItems } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { exportScope } from "./export-scope.js";
import { useExportStore } from "./export-store.js";
import { notesToMarkdown } from "./markdown-file.js";
import { runExport } from "./export-run.js";
import { exportText } from "./messages/index.js";
import "./export.css";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

const FORMATS: readonly ExportFormat[] = ["html", "pdf", "markdown"];

interface FormatChoice {
  readonly format: ExportFormat;
  readonly name: string;
  readonly description: string;
  readonly tocLabel: string;
}

function formatChoices(): readonly FormatChoice[] {
  const text = exportText();
  return [
    { format: "html", name: text.htmlName, description: text.htmlDescription, tocLabel: text.htmlToc },
    { format: "pdf", name: text.pdfName, description: text.pdfDescription, tocLabel: text.pdfToc },
    { format: "markdown", name: text.markdownName, description: text.markdownDescription, tocLabel: text.markdownToc },
  ];
}

function marginChoices(): readonly SelectOption<PdfMargin>[] {
  const text = exportText();
  return [
    { value: "normal", label: text.marginNormal },
    { value: "narrow", label: text.marginNarrow },
    { value: "wide", label: text.marginWide },
  ];
}

/** 마지막으로 고른 형식·옵션은 이 PC 에 기억한다 */
const CHOICE_KEY = "devnote.export";

interface ExportChoice {
  readonly format: ExportFormat;
  /** 목차는 형식마다 따로 기억한다 */
  readonly toc: Readonly<Record<ExportFormat, boolean>>;
  readonly pdfMargin: PdfMargin;
  readonly includeSubfolders: boolean;
}

const DEFAULT_CHOICE: ExportChoice = { format: "html", toc: { html: false, pdf: false, markdown: false }, pdfMargin: "normal", includeSubfolders: true };

function loadChoice(): ExportChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "{}") as Partial<ExportChoice>;
    return {
      format: FORMATS.some((format) => format === saved.format) ? (saved.format as ExportFormat) : DEFAULT_CHOICE.format,
      toc: { html: saved.toc?.html === true, pdf: saved.toc?.pdf === true, markdown: saved.toc?.markdown === true },
      pdfMargin: saved.pdfMargin === "narrow" || saved.pdfMargin === "wide" ? saved.pdfMargin : "normal",
      includeSubfolders: saved.includeSubfolders !== false,
    };
  } catch {
    return DEFAULT_CHOICE;
  }
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** 내보내기 창. 범위는 트리에서 받아 요약만 보이고, 형식과 옵션을 고른다(설계서 10절) */
export function ExportDialog() {
  const keys = useExportStore((state) => state.keys);
  if (keys === null) return null;
  return <ExportDialogBody keys={keys} />;
}

function ExportDialogBody({ keys }: { readonly keys: readonly string[] }) {
  useRestoreFocus();
  const close = useExportStore((state) => state.close);
  const root = useTreeStore((state) => state.root);
  const index = useTreeStore((state) => state.index);
  const [choice, setChoice] = useState(loadChoice);
  const [listOpen, setListOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [losses, setLosses] = useState<readonly string[] | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => outermostItems(index, keys), [index, keys]);
  const scope = useMemo(() => (root === null ? null : exportScope(root, items, choice.includeSubfolders)), [root, items, choice.includeSubfolders]);
  const single = items.notes.length + items.categories.length === 1;
  const noteCount = scope?.notes.length ?? 0;
  // 트리 숫자와 같이 읽을거리만 센다. 폴더 노트는 목록에서 "폴더 노트" 로 밝힌다
  const readableCount = scope === null ? 0 : scope.entries.filter((entry) => entry.kind === "note" && !entry.folderNote).length;

  const update = (patch: Partial<ExportChoice>): void => {
    setChoice((current) => {
      const next = { ...current, ...patch };
      localStorage.setItem(CHOICE_KEY, JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, busy]);

  // 마크다운이면 무엇이 빠지는지 미리 보인다(조용히 버리지 않는다)
  useEffect(() => {
    if (choice.format !== "markdown" || scope === null) {
      setLosses(null);
      return;
    }
    let cancelled = false;
    void notesToMarkdown(scope.notes, "preview").then(
      (result) => !cancelled && setLosses(result.losses),
      () => !cancelled && setLosses([]),
    );
    return () => {
      cancelled = true;
    };
  }, [choice.format, scope]);

  const text = exportText();
  const run = async (): Promise<void> => {
    if (scope === null || noteCount === 0 || busy) return;
    setBusy(true);
    try {
      await flushAllPendingSaves();
      const path = await window.devnote.export.pickTarget(choice.format, scope.title);
      if (path === null) return;
      const { warnings } = await runExport({ scope, format: choice.format, includeToc: choice.toc[choice.format], pdfMargin: choice.pdfMargin, path });
      close();
      reportNotice({
        level: warnings.length > 0 ? "warn" : "info",
        text: [text.exported(fileNameOf(path)), ...warnings].join(" "),
        action: { label: text.openFolder, run: () => void window.devnote.export.reveal(path) },
      });
    } catch (cause) {
      reportError(text.exportFailed, cause);
    } finally {
      setBusy(false);
    }
  };

  if (scope === null) return null;
  const formats = formatChoices();
  const formatInfo = formats.find((item) => item.format === choice.format) ?? formats[0]!;
  const firstItem = items.categories[0] ?? items.notes[0];
  const ScopeIcon = single && firstItem?.kind === "note" ? FileText : Folder;

  return (
    <div className="export-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
      <div
        ref={dialogRef}
        className="export-dialog"
        role="dialog"
        aria-label={text.export}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target === dialogRef.current) void run();
        }}
      >
        <header className="export-header">
          <h2>{text.export}</h2>
          <button type="button" className="export-close" aria-label={text.close} title={text.closeWithShortcut} onClick={close} disabled={busy}>
            <X size={15} aria-hidden />
          </button>
        </header>

        <section className="export-scope" aria-label={text.scope}>
          <div className="export-scope-line">
            <ScopeIcon size={15} aria-hidden className="export-scope-icon" />
            <span className="export-scope-name">{scope.summary}</span>
            <span className="export-scope-count">{text.noteCount(readableCount)}</span>
          </div>
          {scope.hasSubfolders && (
            <label className="export-check">
              <input type="checkbox" checked={choice.includeSubfolders} onChange={(event) => update({ includeSubfolders: event.target.checked })} />
              {text.includeSubfolders}
            </label>
          )}
          {noteCount > 1 && (
            <>
              <button type="button" className="export-disclosure" aria-expanded={listOpen} onClick={() => setListOpen((open) => !open)}>
                {listOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
                {text.showIncludedNotes}
              </button>
              {listOpen && (
                <ol className="export-note-list">
                  {scope.entries.map((entry, position) =>
                    entry.kind === "folder" ? (
                      <li key={position} className="folder" style={{ paddingLeft: entry.depth * 14 }}>
                        {entry.title}
                      </li>
                    ) : (
                      <li key={entry.note.id} style={{ paddingLeft: entry.depth * 14 }}>
                        {scope.notes.find((note) => note.id === entry.note.id)?.title ?? ""}
                        {entry.folderNote && <span className="export-note-tag">{text.folderNote}</span>}
                      </li>
                    ),
                  )}
                </ol>
              )}
            </>
          )}
          {noteCount === 0 && <p className="export-empty">{text.noNotesToExport}</p>}
        </section>

        <section className="export-formats" role="radiogroup" aria-label={text.format}>
          {formats.map((item) => (
            <label key={item.format} className={choice.format === item.format ? "export-format selected" : "export-format"}>
              <input type="radio" name="export-format" checked={choice.format === item.format} onChange={() => update({ format: item.format })} />
              <span className="export-format-text">
                <span className="export-format-name">{item.name}</span>
                <span className="export-format-description">{item.description}</span>
              </span>
            </label>
          ))}
        </section>

        <section className="export-options" aria-label={text.options}>
          <label className="export-check">
            <input type="checkbox" checked={choice.toc[choice.format]} onChange={(event) => update({ toc: { ...choice.toc, [choice.format]: event.target.checked } })} />
            {formatInfo.tocLabel}
          </label>
          {choice.format === "pdf" && (
            <div className="export-option">
              <span>{text.margins}</span>
              <SelectMenu triggerClassName="settings-select" label={text.margins} value={choice.pdfMargin} options={marginChoices()} onChange={(pdfMargin) => update({ pdfMargin })} width={160} />
            </div>
          )}
          {choice.format === "markdown" && (
            <p className="export-losses">
              {losses === null || losses.length === 0 ? "" : text.markdownLosses(losses)}
            </p>
          )}
        </section>

        <footer className="export-footer">
          <button type="button" className="dialog-button" onClick={close} disabled={busy}>
            {text.cancel}
          </button>
          <button type="button" className="dialog-button primary" onClick={() => void run()} disabled={busy || noteCount === 0}>
            {busy ? text.exporting : text.exportButton}
          </button>
        </footer>
      </div>
    </div>
  );
}
