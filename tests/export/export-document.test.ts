import { writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { buildExportDocument, type ExportSources } from "../../src/main/export/export-document.js";
import { DEFAULT_APPEARANCE } from "../../src/shared/app-settings.js";
import type { ExportEntry } from "../../src/shared/export.js";
import { setActiveLocale } from "../../src/shared/i18n/index.js";
import { REFERENCE_LINKED_ID, REFERENCE_NOTE_ID, referenceNoteHtml } from "../fixtures/reference-note.js";

const IMAGE = "img_0123456789ab";
/** 1x1 PNG */
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

function sources(notes: Readonly<Record<string, string>>): ExportSources {
  return {
    readNote: async (note) => notes[note.id] ?? "",
    noteExists: (noteId) => noteId in notes,
    fileUrl: (dataFile) => `file:///vault/${dataFile}`,
    readImage: async () => PNG,
    encodeImage: (png) => ({ mime: "image/png", bytes: png }),
    appearance: DEFAULT_APPEARANCE,
  };
}

const linked = `<!-- devnote v1 -->\n<article data-id="${REFERENCE_LINKED_ID}">\n<h1>다른 노트</h1>\n<p>두 번째 노트 본문</p>\n</article>\n`;

function noteEntry(id: string, depth: number, trail: readonly string[] = []): ExportEntry {
  return { kind: "note", note: { id, categoryPath: "", fileName: `${id}.html` }, depth, folderNote: false, trail };
}

describe("buildExportDocument", () => {
  it("노트 하나: 외부 파일 없이 글꼴·이미지·수식을 품고, 목차를 고르면 그 노트의 제목들이 목차가 된다", async () => {
    const built = await buildExportDocument(
      { title: "내보내기 기준 노트", entries: [noteEntry(REFERENCE_NOTE_ID, 0)], includeToc: true, forPrint: false, diagrams: {} },
      sources({ [REFERENCE_NOTE_ID]: referenceNoteHtml(IMAGE) }),
    );
    const html = built.html;
    if (process.env["EXPORT_SAMPLE"] !== undefined) await writeFile(process.env["EXPORT_SAMPLE"], html);
    // 바깥으로 나가는 주소가 없다(바깥 링크 a[href] 는 누를 때만)
    expect(html).not.toMatch(/(src|url)\(?=?["']?https?:/);
    expect(html).not.toMatch(/<link /);
    expect(html).toContain('font-family:"Pretendard Variable"');
    expect(html).toContain('font-family:"D2Coding"');
    expect(html).toContain("KaTeX_Main");
    expect(html).toContain('<img src="data:image/png;base64,');
    expect(html).toContain('class="toc-item" style="--level: 0" href="#h-1"');
    expect(built.brokenLinks).toBe(1);
    expect(built.missingImages).toBe(0);
  }, 20_000);

  it("목차를 고르지 않으면 본문만 담는다", async () => {
    const built = await buildExportDocument(
      { title: "내보내기 기준 노트", entries: [noteEntry(REFERENCE_NOTE_ID, 0)], includeToc: false, forPrint: false, diagrams: {} },
      sources({ [REFERENCE_NOTE_ID]: referenceNoteHtml(IMAGE) }),
    );
    expect(built.html).not.toContain('<nav class="export-toc"');
    expect(built.html).toContain('<body class="export">');
  }, 20_000);

  it("여러 노트: 트리 순서대로 묶고, 묶음 안 노트 링크는 그 자리로 간다", async () => {
    const built = await buildExportDocument(
      {
        title: "묶음",
        entries: [{ kind: "folder", title: "폴더", depth: 0 }, noteEntry(REFERENCE_NOTE_ID, 1, ["폴더"]), noteEntry(REFERENCE_LINKED_ID, 1, ["폴더"])],
        includeToc: true,
        forPrint: true,
        diagrams: {},
      },
      sources({ [REFERENCE_NOTE_ID]: referenceNoteHtml(IMAGE), [REFERENCE_LINKED_ID]: linked }),
    );
    const html = built.html;
    expect(html.indexOf(`id="${REFERENCE_NOTE_ID}"`)).toBeLessThan(html.indexOf(`id="${REFERENCE_LINKED_ID}"`));
    expect(html).toContain(`<a class="note-link" href="#${REFERENCE_LINKED_ID}">다른 노트</a>`);
    expect(html).toContain('id="1-h-1"');
    expect(built.brokenLinks).toBe(0);
    // PDF 는 왼쪽 목차 대신 첫 장 목차. 노트와 그 제목 1 이 쪽 번호 자리를 받는다
    expect(html).not.toContain('<nav class="export-toc"');
    expect(html).toContain('<div class="toc-folder" style="--level: 0">폴더</div>');
    expect(built.tocTargets[0]).toBe(REFERENCE_NOTE_ID);
    // PDF 는 가변 축을 담지 못한다. 굵기마다 고정한 글꼴을 넣는다
    expect(built.html).toContain('font-family:"Pretendard Variable";font-style:normal;font-weight:650;');
  }, 20_000);

  afterEach(() => setActiveLocale("ko"));

  it("문서 언어와 문서 안 문구(목차·복사 단추)는 내보낼 때의 화면 언어를 따른다", async () => {
    const build = () =>
      buildExportDocument(
        { title: "기준", entries: [noteEntry(REFERENCE_NOTE_ID, 0)], includeToc: true, forPrint: false, diagrams: {} },
        sources({ [REFERENCE_NOTE_ID]: referenceNoteHtml(IMAGE) }),
      );
    const korean = (await build()).html;
    expect(korean).toContain('<html lang="ko" data-copied-label="복사됨">');
    expect(korean).toContain('<div class="export-toc-title">목차</div>');
    setActiveLocale("en");
    const english = (await build()).html;
    expect(english).toContain('<html lang="en" data-copied-label="Copied">');
    expect(english).toContain('<div class="export-toc-title">Contents</div>');
    expect(english).toContain('aria-label="Copy code"');
    expect(english).toContain("<span>Copy</span>");
  }, 20_000);
});
