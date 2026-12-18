import { getSchema } from "@tiptap/core";
import { DOMParser as ProseMirrorParser, type Schema } from "@tiptap/pm/model";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { markdownAssetsFolder } from "@shared/export.js";
import { editorExtensions } from "../editor/extensions.js";
import { headingLines, headingSlug, resolveHeadingLinks, toMarkdown, type DiagramFile, type HeadingLinkTable } from "../editor/markdown-export.js";
import { fileUrlOfLink } from "../editor/file-link-status.js";
import { parseNoteDocument } from "../editor/note-document.js";
import { storedToEditorHtml } from "../editor/schema-bridge.js";
import { editorText } from "../editor/messages/index.js";
import { exportText } from "./messages/index.js";
import { renderDiagram } from "../diagram/diagram-render.js";

/**
 * 마크다운 파일 내보내기(설계서 10.3절). Ctrl+Shift+C 와 같은 변환기를 쓴다.
 * 노트마다 "# 제목" 으로 시작하고, 이미지는 파일 옆 "<이름>.assets" 폴더를 가리킨다.
 */

export interface MarkdownFile {
  readonly markdown: string;
  readonly losses: readonly string[];
  readonly imageIds: readonly string[];
  /** 그림 폴더에 쓸 다이어그램 SVG(파일 이름 → 내용) */
  readonly diagramSvgs: Readonly<Record<string, string>>;
}

/** 저장 파일 하나를 바꾼 결과. 다이어그램 그림은 아직 그리지 않은 코드다 */
interface NoteMarkdown extends Omit<MarkdownFile, "diagramSvgs"> {
  readonly diagramFiles: readonly DiagramFile[];
}

let schema: Schema | null = null;

function noteSchema(): Schema {
  schema ??= getSchema(editorExtensions());
  return schema;
}

/** 저장 파일 → 마크다운 한 덩어리 */
export function noteToMarkdown(fileHtml: string, assetsFolder: string, footnotePrefix: string, headingLinks?: HeadingLinkTable): NoteMarkdown {
  const document = parseNoteDocument(fileHtml);
  if (document === null) return { markdown: "", losses: [], imageIds: [], diagramFiles: [] };
  const holder = window.document.createElement("div");
  holder.innerHTML = storedToEditorHtml(document.bodyHtml);
  const doc = ProseMirrorParser.fromSchema(noteSchema()).parse(holder);
  const result = toMarkdown(doc.content, {
    imagePath: (imageId) => `${assetsFolder}/${imageId}.png`,
    diagramPath: (fileName) => `${assetsFolder}/${fileName}`,
    fileUrl: fileUrlOfLink,
    headingOffset: 1,
    footnotePrefix,
    ...(headingLinks === undefined ? {} : { headingLinks }),
  });
  const title = document.title === "" ? exportText().untitled : document.title;
  return { markdown: `# ${title}${result.markdown === "" ? "" : `\n\n${result.markdown}`}`, losses: result.losses, imageIds: result.imageIds, diagramFiles: result.diagramFiles };
}

/**
 * 맨 앞에 제목 링크 목록을 붙인다. GitHub·VS Code·Typora 에서는 눌러 이동하고, 제목 링크를 모르는 곳에서는 글자 목록이다.
 * 노트 하나면 그 노트의 제목들(노트 제목 줄 아래에), 여럿이면 노트 제목과 그 아래 한 단계(맨 위에).
 */
export function withMarkdownToc(markdown: string, bundle: boolean): string {
  const lines = markdown.split("\n");
  const used = new Map<string, number>();
  const entries: string[] = [];
  for (const { level, text } of headingLines(lines)) {
    const slug = headingSlug(text, used);
    const top = bundle ? 1 : 2;
    if (level < top || level > top + (bundle ? 1 : 2)) continue;
    entries.push(`${"  ".repeat(level - top)}- [${text}](#${slug})`);
  }
  if (entries.length === 0) return markdown;
  const toc = `**${exportText().tableOfContents}**\n\n${entries.join("\n")}`;
  if (bundle) return `${toc}\n\n${markdown}`;
  const [title, ...rest] = lines;
  return [title, "", toc, ...rest].join("\n");
}

/** 고른 노트들을 트리 순서대로 한 파일로. fileBaseName 은 저장할 파일 이름(확장자 없이) */
export async function notesToMarkdown(notes: readonly TreeNoteNode[], fileBaseName: string, includeToc = false): Promise<MarkdownFile> {
  const assetsFolder = markdownAssetsFolder(fileBaseName);
  const files = await Promise.all(notes.map((note) => window.devnote.vault.readNote(note.categoryPath, note.fileName)));
  const links: HeadingLinkTable["links"] = [];
  const parts = files.map((file, index) => noteToMarkdown(file, assetsFolder, notes.length > 1 ? `${index + 1}-` : "", { links, noteId: notes[index]!.id }));
  // 제목 링크는 파일을 다 이은 뒤에야 앵커(GitHub 규칙, 같은 제목은 -1)를 안다
  const resolved = resolveHeadingLinks(parts.map((part) => part.markdown).join("\n\n"), { links, noteId: "" });
  const joined = resolved.markdown;
  return {
    markdown: `${includeToc ? withMarkdownToc(joined, notes.length > 1) : joined}\n`,
    losses: [...new Set([...parts.flatMap((part) => part.losses), ...(resolved.lost ? [editorText().lostNoteLinks] : [])])],
    imageIds: [...new Set(parts.flatMap((part) => part.imageIds))],
    diagramSvgs: await diagramSvgsOf(parts.flatMap((part) => part.diagramFiles)),
  };
}

/** WaveDrom 다이어그램을 그림 파일 내용(SVG)으로. 그리지 못한 것은 빼고 코드블록만 남는다 */
async function diagramSvgsOf(files: readonly DiagramFile[]): Promise<Record<string, string>> {
  const svgs: Record<string, string> = {};
  for (const file of files) {
    const drawn = await renderDiagram(file.source);
    if (drawn.ok) svgs[file.fileName] = drawn.svg.startsWith("<svg") ? `<?xml version="1.0" encoding="UTF-8"?>\n${drawn.svg}` : drawn.svg;
  }
  return svgs;
}
