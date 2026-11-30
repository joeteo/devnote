import { ChevronDown, ChevronRight, FileText, Folder, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ExportFormat, PdfMargin } from "@shared/export.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { withTopicParticle } from "../shell/korean.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { outermostItems } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { exportScope } from "./export-scope.js";
import { useExportStore } from "./export-store.js";
import { notesToMarkdown } from "./markdown-file.js";
import "./export.css";

const FORMATS: readonly { readonly format: ExportFormat; readonly name: string; readonly description: string; readonly tocLabel: string }[] = [
  { format: "html", name: "HTML", description: "파일 하나에 글꼴·이미지·수식을 모두 담습니다. 받는 사람이 더블클릭으로 봅니다.", tocLabel: "왼쪽에 목차 붙이기" },
  { format: "pdf", name: "PDF", description: "A4 인쇄용입니다. 제목은 PDF 뷰어의 책갈피로 들어갑니다.", tocLabel: "첫 장에 목차 넣기(쪽 번호)" },
  { format: "markdown", name: "마크다운", description: "깃허브·슬랙에 옮길 때 씁니다. 일부 서식은 빠집니다.", tocLabel: "맨 앞에 목차 넣기" },
];

const MARGINS: readonly SelectOption<PdfMargin>[] = [
  { value: "normal", label: "보통" },
  { value: "narrow", label: "좁게" },
  { value: "wide", label: "넓게" },
];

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
      format: FORMATS.some((item) => item.format === saved.format) ? (saved.format as ExportFormat) : DEFAULT_CHOICE.format,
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

function baseNameOf(path: string): string {
  return fileNameOf(path).replace(/\.[^.]+$/, "");
}

/** 내보내기 창. 범위는 트리에서 받아 요약만 보이고, 형식과 옵션을 고른다(설계서 10절) */
export function ExportDialog() {
  const keys = useExportStore((state) => state.keys);
  if (keys === null) return null;
  return <ExportDialogBody keys={keys} />;
}

function ExportDialogBody({ keys }: { readonly keys: readonly string[] }) {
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

  const run = async (): Promise<void> => {
    if (scope === null || noteCount === 0 || busy) return;
    setBusy(true);
    try {
      await flushAllPendingSaves();
      const path = await window.devnote.export.pickTarget(choice.format, scope.title);
      if (path === null) return;
      const warnings: string[] = [];
      if (choice.format === "markdown") {
        const file = await notesToMarkdown(scope.notes, baseNameOf(path), choice.toc.markdown);
        const report = await window.devnote.export.markdown(path, { markdown: file.markdown, imageIds: file.imageIds });
        if (file.losses.length > 0) warnings.push(withTopicParticle(file.losses.join(", ")) + " 마크다운에 담기지 않았습니다.");
        if (report.missingImages > 0) warnings.push("이미지 " + report.missingImages + "개를 찾지 못했습니다.");
      } else {
        const report = await window.devnote.export.document(path, {
          title: scope.title,
          entries: scope.entries,
          format: choice.format,
          includeToc: choice.toc[choice.format],
          pdfMargin: choice.pdfMargin,
        });
        if (report.brokenLinks > 0) warnings.push("가리키는 노트가 없는 링크 " + report.brokenLinks + "개는 글자로만 남겼습니다.");
        if (report.missingImages > 0) warnings.push("이미지 " + report.missingImages + "개를 찾지 못했습니다.");
      }
      close();
      reportNotice({
        level: warnings.length > 0 ? "warn" : "info",
        text: [fileNameOf(path) + " 파일로 내보냈습니다.", ...warnings].join(" "),
        action: { label: "폴더 열기", run: () => void window.devnote.export.reveal(path) },
      });
    } catch (cause) {
      reportError("내보내지 못했습니다", cause);
    } finally {
      setBusy(false);
    }
  };

  if (scope === null) return null;
  const formatInfo = FORMATS.find((item) => item.format === choice.format) ?? FORMATS[0]!;
  const firstItem = items.categories[0] ?? items.notes[0];
  const ScopeIcon = single && firstItem?.kind === "note" ? FileText : Folder;

  return (
    <div className="export-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
      <div
        ref={dialogRef}
        className="export-dialog"
        role="dialog"
        aria-label="내보내기"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target === dialogRef.current) void run();
        }}
      >
        <header className="export-header">
          <h2>내보내기</h2>
          <button type="button" className="export-close" aria-label="닫기" title="닫기 (Esc)" onClick={close} disabled={busy}>
            <X size={15} aria-hidden />
          </button>
        </header>

        <section className="export-scope" aria-label="내보낼 범위">
          <div className="export-scope-line">
            <ScopeIcon size={15} aria-hidden className="export-scope-icon" />
            <span className="export-scope-name">{scope.summary}</span>
            <span className="export-scope-count">노트 {readableCount}개</span>
          </div>
          {scope.hasSubfolders && (
            <label className="export-check">
              <input type="checkbox" checked={choice.includeSubfolders} onChange={(event) => update({ includeSubfolders: event.target.checked })} />
              하위 폴더 포함
            </label>
          )}
          {noteCount > 1 && (
            <>
              <button type="button" className="export-disclosure" aria-expanded={listOpen} onClick={() => setListOpen((open) => !open)}>
                {listOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
                포함된 노트 보기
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
                        {entry.folderNote && <span className="export-note-tag">폴더 노트</span>}
                      </li>
                    ),
                  )}
                </ol>
              )}
            </>
          )}
          {noteCount === 0 && <p className="export-empty">내보낼 노트가 없습니다.</p>}
        </section>

        <section className="export-formats" role="radiogroup" aria-label="형식">
          {FORMATS.map((item) => (
            <label key={item.format} className={choice.format === item.format ? "export-format selected" : "export-format"}>
              <input type="radio" name="export-format" checked={choice.format === item.format} onChange={() => update({ format: item.format })} />
              <span className="export-format-text">
                <span className="export-format-name">{item.name}</span>
                <span className="export-format-description">{item.description}</span>
              </span>
            </label>
          ))}
        </section>

        <section className="export-options" aria-label="옵션">
          <label className="export-check">
            <input type="checkbox" checked={choice.toc[choice.format]} onChange={(event) => update({ toc: { ...choice.toc, [choice.format]: event.target.checked } })} />
            {formatInfo.tocLabel}
          </label>
          {choice.format === "pdf" && (
            <div className="export-option">
              <span>여백</span>
              <SelectMenu triggerClassName="settings-select" label="여백" value={choice.pdfMargin} options={MARGINS} onChange={(pdfMargin) => update({ pdfMargin })} width={160} />
            </div>
          )}
          {choice.format === "markdown" && (
            <p className="export-losses">
              {losses === null ? "" : losses.length === 0 ? "빠지는 서식이 없습니다." : "마크다운에 담기지 않는 것: " + losses.join(", ")}
            </p>
          )}
        </section>

        <footer className="export-footer">
          <button type="button" className="dialog-button" onClick={close} disabled={busy}>
            취소
          </button>
          <button type="button" className="dialog-button primary" onClick={() => void run()} disabled={busy || noteCount === 0}>
            {busy ? "내보내는 중…" : "내보내기…"}
          </button>
        </footer>
      </div>
    </div>
  );
}
