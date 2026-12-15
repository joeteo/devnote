import { composeNoteDocument, parseNoteDocument, type NoteDocument } from "./note-document.js";

/** 노트의 article 속성 하나를 바꾼다(페이지 방향 data-page, AI 에게 숨기기 data-ai). 기본값이면 속성을 두지 않는다(null) */

export function articleAttributeOf(document: NoteDocument, name: string): string | null {
  return document.articleAttributes.find(([key]) => key === name)?.[1] ?? null;
}

export function withArticleAttribute(document: NoteDocument, name: string, value: string | null): NoteDocument {
  const others = document.articleAttributes.filter(([key]) => key !== name);
  return { ...document, articleAttributes: value === null ? others : [...others, [name, value] as const] };
}

/** 열린 노트의 속성을 바꾸고 저장까지 마치면 풀린다 */
type ApplyAttribute = (name: string, value: string | null) => Promise<void>;

/** 열려 있는 노트는 편집기가 바꾼다(자동 저장과 부딪히지 않게). 노트 ID → 바꾸는 함수 */
const openNotes = new Map<string, ApplyAttribute>();

export function registerOpenNote(noteId: string, apply: ApplyAttribute): () => void {
  openNotes.set(noteId, apply);
  return () => {
    if (openNotes.get(noteId) === apply) openNotes.delete(noteId);
  };
}

export interface NoteLocation {
  readonly id: string;
  readonly categoryPath: string;
  readonly fileName: string;
}

/** 열려 있지 않은 노트는 파일을 고쳐 저장한다(버전 기록에 남는다). 트리는 부르는 쪽이 다시 읽는다 */
export async function setArticleAttribute(note: NoteLocation, name: string, value: string | null): Promise<void> {
  const apply = openNotes.get(note.id);
  if (apply !== undefined) {
    await apply(name, value);
    return;
  }
  const html = await window.devnote.vault.readNote(note.categoryPath, note.fileName);
  const document = parseNoteDocument(html);
  if (document === null || articleAttributeOf(document, name) === value) return;
  const reply = await window.devnote.vault.saveEditedNote(note.categoryPath, note.fileName, composeNoteDocument(withArticleAttribute(document, name, value), document.bodyHtml), html);
  if (!reply.ok) throw new Error("violations" in reply ? (reply.violations[0]?.detail ?? "") : "changed on disk");
}
