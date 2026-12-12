import type { ExportFormat, PdfMargin } from "./export.js";
import type { Scene, SceneV2 } from "./scene/index.js";
import type { MarkEdits } from "./scene/marks.js";

/**
 * 앱 실행 파일을 한 번 띄워 Electron 이 있어야 하는 일을 맡기는 약속(설계서 11.6절).
 * MCP 서버는 Node 모드로 돌아 화면(Mermaid·인쇄)과 nativeImage 가 없다. 그 일만 앱을 창 없이 띄워 맡긴다.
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

/** 그림 한 장에 표시를 그린다(AI 의 표시 넣기·고치기). 원본 PNG 경로에서 읽고 합성 그림을 composite 경로에 쓴다 */
export interface MarksJobImage {
  readonly original: string;
  readonly scene: Scene;
  readonly edits: MarkEdits;
  /** 그림을 보이는 노트의 본문 폭. 새 표시의 굵기·크기 기준(noteWidthOf) */
  readonly noteWidth: number;
  readonly composite: string;
}

export interface MarksJobRequest {
  /** 그림 속 글자를 그릴 본문 글꼴(Vault 설정). null 이면 Pretendard */
  readonly bodyFont: string | null;
  readonly images: readonly MarksJobImage[];
}

/** 그림마다 새 장면과 합성 그림 크기 */
export interface MarksJobOutcome {
  readonly scene: SceneV2;
  readonly width: number;
  readonly height: number;
  /** 그린 뒤 살펴본 것(글자 넘침·겹침·캔버스 밖). 저장은 막지 않는다 */
  readonly warnings: readonly string[];
  /** 새로 만든 넣은 그림 ID(넣은 그림·배경을 지운 그림). PNG 는 pictureOutputFile 에 있다 */
  readonly pictures: readonly string[];
}

/** 표시 그리기가 새로 만든 그림을 쓰는 자리(합성 그림 옆) */
export function pictureOutputFile(composite: string, id: string): string {
  return `${composite}.${id}.png`;
}

/** 숨은 창이 받는 일: 원본은 바이트로 */
export interface MarksViewRequest {
  readonly bodyFont: string | null;
  /** pictures: 장면이 쓰는 넣은 그림(그림 ID → PNG) */
  /** sources: 표시가 넣을 그림 파일(AI 가 준 경로 → 파일 바이트) */
  readonly images: readonly { readonly original: Uint8Array; readonly pictures: Readonly<Record<string, Uint8Array>>; readonly sources: Readonly<Record<string, Uint8Array>>; readonly scene: Scene; readonly edits: MarkEdits; readonly noteWidth: number }[];
}

export interface MarksViewOutcome extends Omit<MarksJobOutcome, "pictures"> {
  readonly png: Uint8Array;
  /** 새로 만든 그림(그림 ID → PNG) */
  readonly pictures: Readonly<Record<string, Uint8Array>>;
}

export type AppJob =
  | { readonly kind: "convertImage"; readonly source: string; readonly target: string }
  | { readonly kind: "export"; readonly vault: string; readonly request: ExportJobRequest }
  | { readonly kind: "drawMarks"; readonly request: MarksJobRequest };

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
