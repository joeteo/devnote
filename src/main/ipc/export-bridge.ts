import { ipcMain, shell } from "electron";
import { EXPORT_CHANNEL } from "@shared/ipc/contract.js";
import type { ExportDocumentRequest, ExportFormat, MarkdownExportRequest } from "@shared/export.js";
import type { ExportService } from "@main/export/export-service.js";
import { ipcText } from "./messages/index.js";

const FORMATS: readonly ExportFormat[] = ["html", "pdf", "markdown"];

/** 내보내기를 IPC 로 노출한다. 탐색기로 여는 것은 이번에 내보낸 파일만 */
export function registerExportBridge(service: ExportService): () => void {
  const exported = new Set<string>();

  ipcMain.handle(EXPORT_CHANNEL.pickTarget, (_event, format: unknown, title: unknown) => {
    if (!FORMATS.includes(format as ExportFormat) || typeof title !== "string") throw new Error(ipcText().notExportFormat);
    return service.pickTarget(format as ExportFormat, title);
  });
  ipcMain.handle(EXPORT_CHANNEL.document, async (_event, path: string, request: ExportDocumentRequest) => {
    const report = await service.exportDocument(path, request);
    exported.add(report.path);
    return report;
  });
  ipcMain.handle(EXPORT_CHANNEL.markdown, async (_event, path: string, request: MarkdownExportRequest) => {
    const report = await service.exportMarkdown(path, request);
    exported.add(report.path);
    return report;
  });
  ipcMain.handle(EXPORT_CHANNEL.reveal, (_event, path: string) => {
    if (exported.has(path)) shell.showItemInFolder(path);
  });

  return () => {
    for (const channel of Object.values(EXPORT_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
