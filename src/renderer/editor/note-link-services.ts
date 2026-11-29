/**
 * 편집기 확장이 바깥(트리·작업 공간·IPC)에 묻는 것들. 확장은 스토어를 직접 알지 않는다.
 * NoteEditor 가 만들어 넘긴다.
 */
export interface NoteLinkCandidate {
  readonly id: string;
  readonly title: string;
  /** 노트가 든 카테고리 경로 */
  readonly trail: string;
}

export interface NoteLinkServices {
  search(query: string): readonly NoteLinkCandidate[];
  exists(noteId: string): boolean;
  /** Ctrl+클릭. note:// 는 그 노트를 열고, 바깥 주소는 브라우저로 연다. */
  open(href: string): void;
  /** Ctrl+K. 링크 입력창을 연다. */
  editLink(): void;
}
