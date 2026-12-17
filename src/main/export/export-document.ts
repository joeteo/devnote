import contentCss from "@shared/render/note-content.css?raw";
import tokensCss from "@shared/render/tokens.css?raw";
import { HEADING_GAPS, LINE_HEIGHTS, type VaultAppearance } from "@shared/app-settings.js";
import { codeHighlighter, highlightedHtml, isHighlightable, loadCodeLanguage } from "@shared/render/code-tokens.js";
import { escapeAttribute, escapeHtml, headingAnchorId, renderNote, type RenderedHeading, type RenderedNote } from "@shared/render/note-html.js";
import { visibleText } from "@shared/render/visible-text.js";
import { RESAMPLE_MAX_WIDTH, type ExportEntry, type ExportNoteRef } from "@shared/export.js";
import { activeLocale } from "@shared/i18n/index.js";
import { headingsOf, readDocumentMeta } from "@shared/schema/index.js";
import { embeddedFontCss, embeddedKatexCss } from "./export-fonts.js";
import { imageDataUrls, type EncodeImage, type ReadImage } from "./export-images.js";
import pageCss from "./export-page.css?raw";
import pageScript from "./export-page.js?raw";
import { exportDocumentText } from "./messages/index.js";

/**
 * 단일 HTML(설계서 10.1절). 외부 의존 없이 더블클릭으로 열리는 파일 하나를 만든다.
 * 글꼴은 쓴 글자만, 이미지는 data URL, 수식은 KaTeX(글꼴 포함), 코드 색은 인라인 스타일.
 * PDF 도 이 HTML 을 인쇄한다(렌더 경로 하나).
 */

export interface ExportSources {
  readNote(note: ExportNoteRef): Promise<string>;
  /** Vault 에 그 노트가 있는가. 없으면 깨진 링크 */
  noteExists(noteId: string): boolean;
  /** 파일 링크(data-file)의 절대 file:// 주소 */
  fileUrl(dataFile: string): string;
  readonly readImage: ReadImage;
  readonly encodeImage: EncodeImage;
  readonly appearance: VaultAppearance;
}

export interface DocumentRequest {
  readonly title: string;
  readonly entries: readonly ExportEntry[];
  /** 왼쪽 목차. 화면에서만 보인다 */
  readonly includeToc: boolean;
  /** PDF 로 찍을 HTML 인가. 글꼴 넣는 방식이 다르다 */
  readonly forPrint: boolean;
  /** 다이어그램 코드 → 그린 SVG */
  readonly diagrams: Readonly<Record<string, string>>;
}

export interface BuiltDocument {
  readonly html: string;
  readonly brokenLinks: number;
  readonly missingImages: number;
  /** 인쇄 목차 장 항목의 id. PDF 쪽 번호를 찾을 때 쓴다. 목차 장이 없으면 비었다 */
  readonly tocTargets: readonly string[];
}

/** 인쇄용 목차 장의 쪽 번호를 채운다. 번호 자리는 폭을 미리 잡아 두어 채워도 쪽이 밀리지 않는다 */
export function fillTocPageNumbers(html: string, pages: ReadonlyMap<string, number>): string {
  return html.replace(/<span class="toc-page" data-target="([^"]*)"><\/span>/g, (whole, target: string) => {
    const page = pages.get(target.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
    return page === undefined ? whole : `<span class="toc-page" data-target="${target}">${page}</span>`;
  });
}

interface TocLine {
  readonly kind: "note" | "heading" | "folder";
  readonly text: string;
  readonly level: number;
  /** 갈 곳 id. 폴더 이름 줄은 없다 */
  readonly target: string | null;
}

const NOTE_LANGUAGE = /data-lang="([^"]+)"/g;
const NOTE_IMAGE = /data-img="([^"]+)"/g;

function matchesOf(pattern: RegExp, texts: readonly string[]): string[] {
  return texts.flatMap((text) => [...text.matchAll(pattern)].map((match) => match[1] ?? ""));
}

/** 그 노트 안의 제목들. 묶음에서는 제목 1 만 목차에 넣는다(노트 아래 한 단계) */
function headingLines(headings: readonly RenderedHeading[], baseLevel: number, bundle: boolean): TocLine[] {
  const top = bundle ? headings.filter((heading) => heading.level === 2) : headings;
  return top.map((heading) => ({ kind: "heading", text: heading.text, level: baseLevel + heading.level - 2, target: heading.id }));
}

function tocHtml(lines: readonly TocLine[]): string {
  const items = lines.map((line) => {
    const style = ` style="--level: ${line.level}"`;
    if (line.target === null) return `<div class="toc-folder"${style}>${escapeHtml(line.text)}</div>`;
    const kind = line.kind === "note" ? " toc-note" : "";
    return `<a class="toc-item${kind}"${style} href="#${escapeAttribute(line.target)}" title="${escapeAttribute(line.text)}">${escapeHtml(line.text)}</a>`;
  });
  const title = escapeHtml(exportDocumentText().tableOfContents);
  return `<nav class="export-toc" aria-label="${title}"><div class="export-toc-title">${title}</div>${items.join("")}</nav>`;
}

/** 인쇄용 목차 장. 쪽 번호 자리는 비워 두고 PDF 를 한 번 찍은 뒤 채운다(fillTocPageNumbers) */
function printTocHtml(title: string, lines: readonly TocLine[]): string {
  const items = lines.map((line) => {
    const style = ` style="--level: ${line.level}"`;
    if (line.target === null) return `<div class="toc-folder"${style}>${escapeHtml(line.text)}</div>`;
    const kind = line.kind === "note" ? ' class="toc-note"' : "";
    return `<a${kind}${style} href="#${escapeAttribute(line.target)}"><span>${escapeHtml(line.text)}</span><span class="toc-leader"></span><span class="toc-page" data-target="${escapeAttribute(line.target)}"></span></a>`;
  });
  return `<section class="print-toc"><h1>${escapeHtml(title)}</h1>${items.join("")}</section>`;
}

function quoteFamily(name: string): string {
  return `"${name.replace(/["\\]/g, "")}"`;
}

/** 인쇄에는 밝은 색을 쓴다. 다크 모드 색은 화면에서만 */
function screenOnlyDarkTokens(css: string): string {
  return css.replace(/@media \(prefers-color-scheme: dark\)/g, "@media screen and (prefers-color-scheme: dark)");
}

export async function buildExportDocument(request: DocumentRequest, sources: ExportSources): Promise<BuiltDocument> {
  const noteEntries = request.entries.filter((entry): entry is Extract<ExportEntry, { kind: "note" }> => entry.kind === "note");
  const files = await Promise.all(noteEntries.map((entry) => sources.readNote(entry.note)));

  // 렌더는 동기다. 쓰는 언어 문법과 이미지를 먼저 다 불러 둔다
  const languages = [...new Set(matchesOf(NOTE_LANGUAGE, files))].filter(isHighlightable);
  await Promise.all(languages.map(loadCodeLanguage));
  const highlighter = languages.length === 0 ? null : await codeHighlighter();
  const images = await imageDataUrls(matchesOf(NOTE_IMAGE, files), sources.readImage, sources.encodeImage, RESAMPLE_MAX_WIDTH);

  const bundle = noteEntries.length > 1;
  const included = new Set(noteEntries.map((entry) => entry.note.id));
  const includedHeadings = new Map(
    noteEntries.map((entry, index) => [entry.note.id, new Set(headingsOf(files[index] ?? "").flatMap((heading) => (heading.id === null ? [] : [heading.id])))]),
  );
  const rendered: (RenderedNote | null)[] = files.map((file, index) =>
    renderNote(file, {
      idPrefix: bundle ? `${index + 1}-` : "",
      highlight: (code, language) => (highlighter !== null && highlighter.getLoadedLanguages().includes(language) ? highlightedHtml(highlighter, code, language) : null),
      imageSource: (imageId) => images.get(imageId) ?? null,
      diagramSvg: (source) => request.diagrams[source] ?? null,
      noteHref: (noteId, headingId) => (!included.has(noteId) ? null : headingId === null ? `#${noteId}` : `#${headingAnchorId(noteId, headingId)}`),
      headingExists: (noteId, headingId) => includedHeadings.get(noteId)?.has(headingId) ?? null,
      noteExists: (noteId) => sources.noteExists(noteId),
      fileHref: (dataFile) => sources.fileUrl(dataFile),
      openDetails: request.forPrint,
    }),
  );

  const toc: TocLine[] = [];
  const articles: string[] = [];
  let noteIndex = 0;
  for (const entry of request.entries) {
    if (entry.kind === "folder") {
      if (bundle) toc.push({ kind: "folder", text: entry.title, level: entry.depth, target: null });
      continue;
    }
    const note = rendered[noteIndex];
    const landscape = readDocumentMeta(files[noteIndex] ?? "")?.page === "landscape";
    noteIndex += 1;
    if (note === null || note === undefined) continue;
    const title = note.title === "" ? exportDocumentText().untitled : note.title;
    if (bundle) toc.push({ kind: "note", text: title, level: entry.depth, target: entry.note.id });
    toc.push(...headingLines(note.headings, bundle ? entry.depth + 1 : 0, bundle));
    const trail = entry.trail.length === 0 ? "" : `<div class="export-trail">${entry.trail.map((name) => `<span>${escapeHtml(name)}</span>`).join("")}</div>`;
    articles.push(
      `<article class="note-sheet export-note" id="${escapeAttribute(entry.note.id)}"${landscape ? ' data-page="landscape"' : ""}>${trail}<h1 class="note-title">${escapeHtml(title)}</h1><div class="note-body">${note.bodyHtml}</div></article>`,
    );
  }

  const notes = rendered.filter((note): note is RenderedNote => note !== null);
  // 목차는 고른 때만. 화면은 왼쪽 목차, 인쇄는 첫 장에 쪽 번호 달린 목차(책갈피는 목차와 상관없이 늘 들어간다)
  const hasEntries = toc.some((line) => line.target !== null);
  const hasToc = request.includeToc && !request.forPrint && hasEntries;
  const hasPrintToc = request.includeToc && request.forPrint && hasEntries;
  const body = [
    hasToc ? tocHtml(toc) : "",
    `<main class="export-main">`,
    hasPrintToc ? printTocHtml(request.title, toc) : "",
    articles.join("\n"),
    "</main>",
  ].join("\n");

  const codeText = notes.map((note) => note.codeText).join("");
  const mathText = notes.map((note) => note.mathText).join("");
  const { bodyFont, bodyFontSize, lineSpacing, headingSpacing } = sources.appearance;
  const [fontCss, katexCss] = await Promise.all([
    embeddedFontCss({ text: visibleText(body) + request.title, codeText, bodyFont, forPrint: request.forPrint }),
    mathText === "" ? Promise.resolve("") : embeddedKatexCss(mathText),
  ]);
  const appearanceCss = `:root{--body-size:${bodyFontSize}px;--line-height:${LINE_HEIGHTS[lineSpacing]};--heading-gap:${HEADING_GAPS[headingSpacing]};${bodyFont === null ? "" : `--font-reading:${quoteFamily(bodyFont)}, var(--font-body);`}}`;

  // 문서 안 스크립트(export-page.js)는 메시지를 읽지 못한다. 그때 쓸 문구는 <html> 의 data- 속성으로 넣는다
  const html = [
    "<!doctype html>",
    `<html lang="${activeLocale()}" data-copied-label="${escapeAttribute(exportDocumentText().copied)}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="generator" content="DevNote">',
    `<title>${escapeHtml(request.title)}</title>`,
    `<style>${fontCss}\n${screenOnlyDarkTokens(tokensCss)}\n${appearanceCss}\n${katexCss}\n${contentCss}\n${pageCss}</style>`,
    "</head>",
    `<body class="export${hasToc ? " has-toc" : ""}">`,
    body,
    `<script>${pageScript}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");

  return {
    html,
    brokenLinks: notes.reduce((total, note) => total + note.brokenLinks, 0),
    missingImages: new Set(notes.flatMap((note) => note.missingImages)).size,
    tocTargets: hasPrintToc ? toc.flatMap((line) => (line.target === null ? [] : [line.target])) : [],
  };
}
