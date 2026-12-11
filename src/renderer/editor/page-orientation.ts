import { composeNoteDocument, parseNoteDocument, type NoteDocument } from "./note-document.js";
import { useTreeStore } from "../tree/tree-store.js";

/** 노트 페이지 방향(설계서 9.1). 저장은 article 의 data-page="landscape", 세로는 값을 쓰지 않는다 */
export type PageOrientation = "portrait" | "landscape";

export function pageOf(document: NoteDocument): PageOrientation {
  return document.articleAttributes.some(([name, value]) => name === "data-page" && value === "landscape") ? "landscape" : "portrait";
}

export function withPage(document: NoteDocument, page: PageOrientation): NoteDocument {
  const others = document.articleAttributes.filter(([name]) => name !== "data-page");
  return { ...document, articleAttributes: page === "landscape" ? [...others, ["data-page", "landscape"] as const] : others };
}

/** 열려 있는 노트는 편집기가 바꾼다(자동 저장과 부딪히지 않게). 노트 ID → 바꾸는 함수 */
const openNotes = new Map<string, (page: PageOrientation) => void>();

export function registerOpenNotePage(noteId: string, apply: (page: PageOrientation) => void): () => void {
  openNotes.set(noteId, apply);
  return () => {
    if (openNotes.get(noteId) === apply) openNotes.delete(noteId);
  };
}

interface NoteLocation {
  readonly id: string;
  readonly categoryPath: string;
  readonly fileName: string;
}

/** 노트의 페이지 방향을 바꾼다. 열려 있지 않은 노트는 파일을 고쳐 저장한다(버전 기록에 남는다) */
export async function setNotePage(note: NoteLocation, page: PageOrientation): Promise<void> {
  const apply = openNotes.get(note.id);
  if (apply !== undefined) {
    apply(page);
    return;
  }
  const html = await window.devnote.vault.readNote(note.categoryPath, note.fileName);
  const document = parseNoteDocument(html);
  if (document === null || pageOf(document) === page) return;
  const reply = await window.devnote.vault.saveEditedNote(note.categoryPath, note.fileName, composeNoteDocument(withPage(document, page), document.bodyHtml), html);
  if (!reply.ok) throw new Error("violations" in reply ? (reply.violations[0]?.detail ?? "") : "changed on disk");
  // 트리 우클릭 메뉴가 바뀐 방향을 보게 한다
  await useTreeStore.getState().reload();
}
