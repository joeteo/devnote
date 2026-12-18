import type { ExportFormat, ExportReport, PdfMargin } from "@shared/export.js";
import type { ExportScope } from "./export-scope.js";
import { notesToMarkdown } from "./markdown-file.js";
import { diagramSvgsOf } from "./export-diagrams.js";
import { exportText } from "./messages/index.js";

/**
 * 내보내기 한 번(설계서 10절). 내보내기 창과 창 없는 내보내기(MCP 가 맡긴 일)가 같이 쓴다.
 * 쓸 곳(path)은 main 이 허락한 경로여야 한다(저장 창에서 고른 것이나 맡긴 일의 경로).
 */

export interface ExportRun {
  readonly scope: ExportScope;
  readonly format: ExportFormat;
  readonly includeToc: boolean;
  readonly pdfMargin: PdfMargin;
  readonly path: string;
}

export interface ExportOutcome {
  readonly report: ExportReport;
  /** 사용자에게 알릴 것(합니다체) */
  readonly warnings: readonly string[];
}

/** 파일 이름(확장자 뺀). 마크다운의 이미지 폴더 이름이 된다 */
function baseNameOf(path: string): string {
  return (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");
}

export async function runExport(run: ExportRun): Promise<ExportOutcome> {
  const text = exportText();
  const warnings: string[] = [];
  if (run.format === "markdown") {
    const file = await notesToMarkdown(run.scope.notes, baseNameOf(run.path), run.includeToc);
    const report = await window.devnote.export.markdown(run.path, { markdown: file.markdown, imageIds: file.imageIds, diagramSvgs: file.diagramSvgs });
    if (report.missingImages > 0) warnings.push(text.missingImages(report.missingImages));
    return { report, warnings };
  }
  const report = await window.devnote.export.document(run.path, {
    title: run.scope.title,
    entries: run.scope.entries,
    format: run.format,
    includeToc: run.includeToc,
    pdfMargin: run.pdfMargin,
    diagrams: await diagramSvgsOf(run.scope.notes),
  });
  if (report.brokenLinks > 0) warnings.push(text.brokenLinks(report.brokenLinks));
  if (report.missingImages > 0) warnings.push(text.missingImages(report.missingImages));
  return { report, warnings };
}
