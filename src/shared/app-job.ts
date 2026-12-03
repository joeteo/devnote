import type { ExportFormat, PdfMargin } from "./export.js";

/**
 * 앱 실행 파일을 한 번 띄워 Electron 이 있어야 하는 일을 맡기는 약속(설계서 11.6절).
 * MCP 서버는 Node 모드로 돌아 화면(Mermaid·인쇄)과 OS 휴지통이 없다. 그 일만 앱을 창 없이 띄워 맡긴다.
 * 일은 JSON 파일로 넘기고, 결과는 그 옆 "<파일>.result.json" 으로 받는다.
 */

export const APP_JOB_FLAG = "--devnote-job";

export interface ExportJobRequest {
  /** 내보낼 노트 ID 와 폴더 경로. 트리 순서로 펼친다(앱의 내보내기와 같다) */
  readonly notes: readonly string[];
  readonly folders: readonly string[];
  readonly includeSubfolders: boolean;
  readonly format: ExportFormat;
  readonly includeToc: boolean;
  readonly pdfMargin: PdfMargin;
  /** 쓸 파일의 절대 경로 */
  readonly path: string;
}

export interface ExportJobReport {
  readonly path: string;
  readonly bytes: number;
  readonly noteCount: number;
  readonly warnings: readonly string[];
}

export type AppJob =
  | { readonly kind: "trash"; readonly paths: readonly string[] }
  | { readonly kind: "convertImage"; readonly source: string; readonly target: string }
  | { readonly kind: "export"; readonly vault: string; readonly request: ExportJobRequest };

export type AppJobResult = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };

export function appJobResultFile(jobFile: string): string {
  return `${jobFile}.result.json`;
}

/** 실행 인자에서 일 파일을 찾는다. 앱으로 띄운 것이면 null */
export function appJobFileOf(argv: readonly string[]): string | null {
  const at = argv.indexOf(APP_JOB_FLAG);
  const file = at < 0 ? undefined : argv[at + 1];
  return file === undefined || file === "" ? null : file;
}
