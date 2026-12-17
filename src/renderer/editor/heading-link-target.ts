import { documentProblem, headingsOf, type HeadingEntry } from "@shared/schema/index.js";
import type { NoteLocation } from "./article-attribute.js";

/**
 * 제목 링크를 걸 노트의 제목들과 그 제목의 ID(설계서 4.6절).
 * 열린 노트는 그 편집기를 거치고(자동 저장과 부딪히지 않게), 닫힌 노트는 파일에 ID 만 적는다(수정일·버전 기록 그대로).
 */

export interface NoteHeadings {
  readonly headings: readonly HeadingEntry[];
  /** 읽기 전용으로 열리는 노트. ID 가 이미 있는 제목만 고를 수 있다 */
  readonly readOnly: boolean;
}

export interface OpenNoteHeadings {
  headings(): NoteHeadings;
  /** index 번째 제목에 ID 를 주고 저장까지 마치면 그 ID. 줄 수 없으면 null */
  assign(index: number, text: string): Promise<string | null>;
}

const openNotes = new Map<string, OpenNoteHeadings>();

export function registerOpenNoteHeadings(noteId: string, access: OpenNoteHeadings): () => void {
  openNotes.set(noteId, access);
  return () => {
    if (openNotes.get(noteId) === access) openNotes.delete(noteId);
  };
}

export async function noteHeadings(note: NoteLocation): Promise<NoteHeadings> {
  const open = openNotes.get(note.id);
  if (open !== undefined) return open.headings();
  const html = await window.devnote.vault.readNote(note.categoryPath, note.fileName);
  return { headings: headingsOf(html), readOnly: documentProblem(html) !== null };
}

/** 고른 제목의 ID. 없으면 준다. 줄 수 없으면 null(링크를 걸지 않고 알린다) */
export async function headingIdFor(note: NoteLocation, index: number, heading: HeadingEntry): Promise<string | null> {
  if (heading.id !== null) return heading.id;
  const open = openNotes.get(note.id);
  if (open !== undefined) return open.assign(index, heading.text);
  return window.devnote.vault.assignHeadingId(note.categoryPath, note.fileName, index, heading.text);
}
