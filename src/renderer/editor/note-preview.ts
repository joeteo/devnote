import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { parseNoteDocument } from "./note-document.js";

const PREVIEW_LENGTH = 160;
const cache = new Map<string, { readonly updated: string | null; readonly text: string }>();

/** 노트 본문 앞부분을 글자만 꺼낸다. 제목 링크면 그 제목부터(제목이 없으면 노트 처음부터). 고친 시각이 같으면 다시 읽지 않는다. */
export async function notePreviewText(note: TreeNoteNode, headingId: string | null = null): Promise<string> {
  const key = headingId === null ? note.id : `${note.id}#${headingId}`;
  const cached = cache.get(key);
  if (cached !== undefined && cached.updated === note.updated) return cached.text;
  const html = await window.devnote.vault.readNote(note.categoryPath, note.fileName);
  const body = parseNoteDocument(html)?.bodyHtml ?? "";
  const holder = document.createElement("template");
  holder.innerHTML = body.replace(/<\/(p|h[2-4]|li|pre|blockquote|div|tr)>/g, "$& ");
  const text = textFrom(holder.content, headingId).replace(/\s+/g, " ").trim();
  const preview = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;
  cache.set(key, { updated: note.updated, text: preview });
  return preview;
}

function textFrom(body: DocumentFragment, headingId: string | null): string {
  const heading = headingId === null ? null : Array.from(body.querySelectorAll("h2, h3, h4")).find((element) => element.getAttribute("data-id") === headingId);
  const last = body.lastChild;
  if (heading === undefined || heading === null || last === null) return body.textContent ?? "";
  const range = document.createRange();
  range.setStartBefore(heading);
  range.setEndAfter(last);
  return range.toString();
}
