import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";

/**
 * 인쇄한 PDF 에서 링크 대상(요소 id)이 놓인 쪽 번호(1 부터)를 읽는다.
 * Chromium 은 문서 안 링크의 대상을 이름 붙은 목적지(카탈로그의 /Dests)로 적는다.
 */
export async function destinationPages(pdf: Uint8Array, ids: readonly string[]): Promise<ReadonlyMap<string, number>> {
  const document = await PDFDocument.load(pdf, { updateMetadata: false });
  const pageIndex = new Map(document.getPages().map((page, index) => [page.ref.toString(), index + 1]));
  const destinations = document.catalog.lookupMaybe(PDFName.of("Dests"), PDFDict);
  const pages = new Map<string, number>();
  if (destinations === undefined) return pages;
  for (const id of ids) {
    const destination = destinations.lookupMaybe(PDFName.of(id), PDFArray);
    const page = destination?.get(0);
    if (page instanceof PDFRef) {
      const number = pageIndex.get(page.toString());
      if (number !== undefined) pages.set(id, number);
    }
  }
  return pages;
}
