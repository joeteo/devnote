/**
 * 내보내기(설계서 10절)의 요청·결과 형식. main 과 renderer 가 함께 쓴다.
 * 범위는 트리에서 받는다. renderer 가 고른 항목을 트리 순서의 노트 목록으로 펼쳐 넘긴다.
 */

export type ExportFormat = "html" | "pdf" | "markdown";

/** 내보낸 문서의 이미지 최대 폭(px). 본문 폭의 두 배라 고해상도 화면에서도 선명하고, 캡처가 많아도 메일 첨부 한계를 넘지 않는다 */
export const RESAMPLE_MAX_WIDTH = 1600;

export type PdfMargin = "normal" | "narrow" | "wide";

export const PDF_MARGINS_LIST: readonly PdfMargin[] = ["normal", "narrow", "wide"];

/** PDF 여백(인치). 위·아래는 머리말·꼬리말 자리를 둔다. 페이지 구분 표시도 이 값으로 쪽을 나눈다 */
export const PDF_MARGINS: Readonly<Record<PdfMargin, { readonly side: number; readonly edge: number }>> = {
  narrow: { side: 0.4, edge: 0.6 },
  normal: { side: 0.75, edge: 0.8 },
  wide: { side: 1, edge: 1 },
};

/** A4(인치). 가로 페이지는 폭과 높이를 바꾼다 */
export const A4_INCHES = { width: 210 / 25.4, height: 297 / 25.4 } as const;

export interface ExportNoteRef {
  readonly id: string;
  readonly categoryPath: string;
  readonly fileName: string;
}

/** 내보낼 문서의 한 줄. 트리 순서이고 depth 는 내보내는 범위 안의 깊이(0 부터) */
export type ExportEntry =
  | {
      readonly kind: "note";
      readonly note: ExportNoteRef;
      readonly depth: number;
      /** 그 폴더의 폴더 노트. 목차에서 폴더 자리에 선다 */
      readonly folderNote: boolean;
      /** 범위 안에서 이 노트가 든 폴더 이름들. 노트 제목 위 위치 표시 */
      readonly trail: readonly string[];
    }
  | { readonly kind: "folder"; readonly title: string; readonly depth: number };

export interface ExportDocumentRequest {
  /** 문서 이름. 노트 하나면 그 제목, 폴더면 폴더 이름 */
  readonly title: string;
  readonly entries: readonly ExportEntry[];
  readonly format: "html" | "pdf";
  /** 목차. HTML 은 왼쪽, PDF 는 첫 장(쪽 번호). PDF 책갈피는 이와 상관없이 늘 들어간다 */
  readonly includeToc: boolean;
  readonly pdfMargin: PdfMargin;
  /** 다이어그램 코드 → 그린 SVG. 그림은 화면 쪽(Mermaid)이 그려 넘긴다. 없는 코드는 코드블록으로 나간다 */
  readonly diagrams: Readonly<Record<string, string>>;
}

export interface ExportReport {
  readonly path: string;
  readonly bytes: number;
  /** 가리키는 노트가 없어 글자로만 남긴 링크 수 */
  readonly brokenLinks: number;
  /** 찾지 못한 이미지 수 */
  readonly missingImages: number;
}

/** 마크다운 파일. 이미지는 파일 옆 "<이름>.assets" 폴더에 복사한다(Typora 와 같은 방식) */
export interface MarkdownExportRequest {
  readonly markdown: string;
  readonly imageIds: readonly string[];
  /** 그림 폴더에 함께 쓸 SVG(파일 이름 → 내용). 마크다운이 그리지 못하는 다이어그램(WaveDrom)의 그림이다 */
  readonly diagramSvgs: Readonly<Record<string, string>>;
}

export function markdownAssetsFolder(fileBaseName: string): string {
  return `${fileBaseName}.assets`;
}

/** 파일 이름에 쓸 수 없는 글자(Windows 금지 문자·제어 문자)를 뺀다. 비면 fallback */
export function exportFileName(title: string, fallback: string): string {
  const cleaned = [...title]
    .map((character) => (character.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(character) ? " " : character))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return cleaned === "" ? fallback : cleaned.slice(0, 120);
}
