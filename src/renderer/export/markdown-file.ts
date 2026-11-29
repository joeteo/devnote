import { getSchema } from "@tiptap/core";
import { DOMParser as ProseMirrorParser, type Schema } from "@tiptap/pm/model";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { markdownAssetsFolder } from "@shared/export.js";
import { editorExtensions } from "../editor/extensions.js";
import { toMarkdown } from "../editor/markdown-export.js";
import { parseNoteDocument } from "../editor/note-document.js";
import { storedToEditorHtml } from "../editor/schema-bridge.js";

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
    headingOffset: 1,
    footnotePrefix,
  });
  const title = document.title === "" ? "제목 없음" : document.title;
  return { markdown: `# ${title}${result.markdown === "" ? "" : `\n\n${result.markdown}`}`, losses: result.losses, imageIds: result.imageIds };
}

/** 고른 노트들을 트리 순서대로 한 파일로. fileBaseName 은 저장할 파일 이름(확장자 없이) */
export async function notesToMarkdown(notes: readonly TreeNoteNode[], fileBaseName: string): Promise<MarkdownFile> {
  const assetsFolder = markdownAssetsFolder(fileBaseName);
  const files = await Promise.all(notes.map((note) => window.devnote.vault.readNote(note.categoryPath, note.fileName)));
  const parts = files.map((file, index) => noteToMarkdown(file, assetsFolder, notes.length > 1 ? `${index + 1}-` : ""));
  return {
    markdown: `${parts.map((part) => part.markdown).join("\n\n")}\n`,
    losses: [...new Set(parts.flatMap((part) => part.losses))],
    imageIds: [...new Set(parts.flatMap((part) => part.imageIds))],
  };
}
