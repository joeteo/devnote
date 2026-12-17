export type NoteId = `n_${string}`;
export type ImageId = `img_${string}`;
export type DiagramId = `dg_${string}`;
export type HeadingId = `h_${string}`;

/**
 * 48비트. 노트 10만 개에서도 충돌 확률이 무시할 수준이다.
 * 실제 발급은 Vault 계층에서 중복 확인 후 확정한다.
 */
const ID_BYTE_COUNT = 6;

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createNoteId(): NoteId {
  return `n_${randomHex(ID_BYTE_COUNT)}`;
}

export function createImageId(): ImageId {
  return `img_${randomHex(ID_BYTE_COUNT)}`;
}

/** 노트 안 다이어그램 하나. AI 에게 "이 다이어그램" 을 가리킬 때 쓴다 */
export function createDiagramId(): DiagramId {
  return `dg_${randomHex(ID_BYTE_COUNT)}`;
}

/** 노트 안 제목(h2~h4) 하나. 노트 안에서만 겹치지 않으면 된다(설계서 4.6절) */
export function createHeadingId(): HeadingId {
  return `h_${randomHex(ID_BYTE_COUNT)}`;
}

const NOTE_LINK_PREFIX = "note://";
const NOTE_LINK_PATTERN = /^note:\/\/(n_[0-9a-f]{12})(?:#(h_[0-9a-f]{12}))?$/;

export interface NoteLinkTarget {
  readonly noteId: NoteId;
  /** 제목 링크면 그 제목 ID */
  readonly headingId: HeadingId | null;
}

export function buildNoteLink(id: NoteId, headingId: HeadingId | null = null): string {
  return headingId === null ? `${NOTE_LINK_PREFIX}${id}` : `${NOTE_LINK_PREFIX}${id}#${headingId}`;
}

/** note:// 링크(제목 링크 포함)가 가리키는 노트와 제목. 링크가 아니면 null. */
export function parseNoteLinkTarget(href: string): NoteLinkTarget | null {
  const match = NOTE_LINK_PATTERN.exec(href);
  if (match === null) return null;
  return { noteId: match[1] as NoteId, headingId: (match[2] as HeadingId | undefined) ?? null };
}

/** note:// 링크에서 노트 ID 를 꺼낸다. 제목 링크도 그 노트다. 링크가 아니면 null. */
export function parseNoteLink(href: string): NoteId | null {
  return parseNoteLinkTarget(href)?.noteId ?? null;
}
