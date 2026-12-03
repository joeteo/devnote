export type NoteId = `n_${string}`;
export type ImageId = `img_${string}`;
export type DiagramId = `dg_${string}`;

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

const NOTE_LINK_PREFIX = "note://";

export function buildNoteLink(id: NoteId): string {
  return `${NOTE_LINK_PREFIX}${id}`;
}

/** note:// 링크에서 노트 ID 를 꺼낸다. 링크가 아니면 null. */
export function parseNoteLink(href: string): NoteId | null {
  if (!href.startsWith(NOTE_LINK_PREFIX)) return null;
  const id = href.slice(NOTE_LINK_PREFIX.length);
  return /^n_[0-9a-f]{12}$/.test(id) ? (id as NoteId) : null;
}
