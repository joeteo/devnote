/** 노트마다 마지막으로 보던 자리. 편집기가 적고, 뒤로·앞으로 기록이 떠날 때 옮겨 담는다 */
export interface NoteView {
  readonly scrollTop: number;
  readonly anchor: number;
  readonly head: number;
}

const views = new Map<string, NoteView>();

export function rememberNoteView(noteId: string, view: NoteView): void {
  views.set(noteId, view);
}

export function lastNoteView(noteId: string): NoteView | null {
  return views.get(noteId) ?? null;
}
