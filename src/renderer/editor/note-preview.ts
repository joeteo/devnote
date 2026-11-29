import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { parseNoteDocument } from "./note-document.js";

const PREVIEW_LENGTH = 160;
const cache = new Map<string, { readonly updated: string | null; readonly text: string }>();

/** 노트 본문 앞부분을 글자만 꺼낸다. 고친 시각이 같으면 다시 읽지 않는다. */
export async function notePreviewText(note: TreeNoteNode): Promise<string> {
  const cached = cache.get(note.id);
  if (cached !== undefined && cached.updated === note.updated) return cached.text;
  const html = await window.devnote.vault.readNote(note.categoryPath, note.fileName);
  const body = parseNoteDocument(html)?.bodyHtml ?? "";
  const holder = document.createElement("template");
  holder.innerHTML = body.replace(/<\/(p|h[2-4]|li|pre|blockquote|div|tr)>/g, "$& ");
  const text = (holder.content.textContent ?? "").replace(/\s+/g, " ").trim();
  const preview = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;
  cache.set(note.id, { updated: note.updated, text: preview });
  return preview;
}
