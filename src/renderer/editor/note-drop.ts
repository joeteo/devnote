/**
 * 트리에서 노트를 끌어 편집기에 놓는 길. 트리의 끌기(dnd-kit)는 편집기를 모르므로
 * 열린 편집기(칸마다 하나)가 여기에 받는 함수를 걸어 둔다.
 */
export interface NoteDropPoint {
  readonly x: number;
  readonly y: number;
}

/** 그 자리가 자기 본문이면 링크를 넣고 true */
type NoteDropTarget = (noteIds: readonly string[], point: NoteDropPoint) => boolean;

const targets = new Set<NoteDropTarget>();

export function registerNoteDropTarget(next: NoteDropTarget): () => void {
  targets.add(next);
  return () => {
    targets.delete(next);
  };
}

/** 그 자리가 편집기 본문이면 노트 링크를 넣고 true. */
export function dropNotesAt(noteIds: readonly string[], point: NoteDropPoint): boolean {
  for (const target of targets) {
    if (target(noteIds, point)) return true;
  }
  return false;
}
