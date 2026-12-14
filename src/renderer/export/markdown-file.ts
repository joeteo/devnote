import { getSchema } from "@tiptap/core";
import { DOMParser as ProseMirrorParser, type Schema } from "@tiptap/pm/model";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { markdownAssetsFolder } from "@shared/export.js";
import { editorExtensions } from "../editor/extensions.js";
import { toMarkdown } from "../editor/markdown-export.js";
import { fileUrlOfLink } from "../editor/file-link-status.js";
import { parseNoteDocument } from "../editor/note-document.js";
import { storedToEditorHtml } from "../editor/schema-bridge.js";
import { exportText } from "./messages/index.js";

/**
 * 마크다운 파일 내보내기(설계서 10.3절). Ctrl+Shift+C 와 같은 변환기를 쓴다.
 * 노트마다 "# 제목" 으로 시작하고, 이미지는 파일 옆 "<이름>.assets" 폴더를 가리킨다.
 */

export interface MarkdownFile {
  readonly markdown: string;
  readonly losses: readonly string[];
  readonly imageIds: readonly string[];
}

let schema: Schema | null = null;

function noteSchema(): Schema {
  schema ??= getSchema(editorExtensions());
  return schema;
}

/** 저장 파일 → 마크다운 한 덩어리 */
export function noteToMarkdown(fileHtml: string, assetsFolder: string, footnotePrefix: string): MarkdownFile {
  const document = parseNoteDocument(fileHtml);
  if (document === null) return { markdown: "", losses: [], imageIds: [] };
  const holder = window.document.createElement("div");
  holder.innerHTML = storedToEditorHtml(document.bodyHtml);
  const doc = ProseMirrorParser.fromSchema(noteSchema()).parse(holder);
  const result = toMarkdown(doc.content, {
    imagePath: (imageId) => `${assetsFolder}/${imageId}.png`,
    fileUrl: fileUrlOfLink,
    headingOffset: 1,
    footnotePrefix,
  });
  const title = document.title === "" ? exportText().untitled : document.title;
  return { markdown: `# ${title}${result.markdown === "" ? "" : `\n\n${result.markdown}`}`, losses: result.losses, imageIds: result.imageIds };
}

/** GitHub 이 제목에 붙이는 앵커. 소문자로, 글자·숫자·공백·하이픈만 남기고 공백은 하이픈. 같은 이름은 -1, -2 */
function headingSlug(text: string, used: Map<string, number>): string {
  const base = text
    .replace(/\\(.)/g, "$1")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, "")
    .replace(/ /g, "-");
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

/**
 * 맨 앞에 제목 링크 목록을 붙인다. GitHub·VS Code·Typora 에서는 눌러 이동하고, 제목 링크를 모르는 곳에서는 글자 목록이다.
 * 노트 하나면 그 노트의 제목들(노트 제목 줄 아래에), 여럿이면 노트 제목과 그 아래 한 단계(맨 위에).
 */
export function withMarkdownToc(markdown: string, bundle: boolean): string {
  const lines = markdown.split("\n");
  const used = new Map<string, number>();
  const entries: string[] = [];
  let fence: string | null = null;
  for (const line of lines) {
    const opener = /^(```|~~~)/.exec(line)?.[1];
    if (opener !== undefined && (fence === null || fence === opener)) {
      fence = fence === null ? opener : null;
      continue;
    }
    const heading = fence === null ? /^(#{1,6}) (.*)$/.exec(line) : null;
    if (heading === null) continue;
    const level = heading[1]!.length;
    const text = heading[2]!;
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
  const parts = files.map((file, index) => noteToMarkdown(file, assetsFolder, notes.length > 1 ? `${index + 1}-` : ""));
  const joined = parts.map((part) => part.markdown).join("\n\n");
  return {
    markdown: `${includeToc ? withMarkdownToc(joined, notes.length > 1) : joined}\n`,
    losses: [...new Set(parts.flatMap((part) => part.losses))],
    imageIds: [...new Set(parts.flatMap((part) => part.imageIds))],
  };
}
