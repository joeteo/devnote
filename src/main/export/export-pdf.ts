import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserWindow } from "electron";
import type { PdfMargin } from "@shared/export.js";

/**
 * PDF(설계서 10.2절). 단일 HTML 을 숨은 창에 띄워 printToPDF 한다. 렌더 경로가 하나라 두 결과가 어긋나지 않는다.
 * A4(가로 페이지 노트는 A4 가로), 머리말에 문서 이름, 꼬리말에 쪽 번호. 제목은 PDF 책갈피가 된다.
 */

/** 여백(인치). 위·아래는 머리말·꼬리말 자리를 둔다 */
const MARGINS: Readonly<Record<PdfMargin, { readonly side: number; readonly edge: number }>> = {
  narrow: { side: 0.4, edge: 0.6 },
  normal: { side: 0.75, edge: 0.8 },
  wide: { side: 1, edge: 1 },
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 머리말·꼬리말은 문서와 따로 그려진다. 글자 크기를 직접 줘야 보인다 */
const TEMPLATE_STYLE = "font-family: 'Pretendard Variable', Pretendard, sans-serif; font-size: 8px; color: #94a3b8; width: 100%;";

export async function printHtmlToPdf(html: string, title: string, margin: PdfMargin): Promise<Buffer> {
  const page = join(tmpdir(), `devnote-export-${process.pid}-${Date.now()}.html`);
  await writeFile(page, html, "utf8");
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await window.loadFile(page);
    await window.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
    const { side, edge } = MARGINS[margin];
    return await window.webContents.printToPDF({
      pageSize: "A4",
      // 노트마다 @page 로 세로·가로를 정한다(export-page.css)
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: edge, bottom: edge, left: side, right: side },
      displayHeaderFooter: true,
      headerTemplate: `<div style="${TEMPLATE_STYLE} padding: 0 ${side}in; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">${escapeHtml(title)}</div>`,
      footerTemplate: `<div style="${TEMPLATE_STYLE} text-align: center;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
      generateDocumentOutline: true,
      generateTaggedPDF: true,
    });
  } finally {
    window.destroy();
    await rm(page, { force: true });
  }
}
