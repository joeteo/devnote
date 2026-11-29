/**
 * 트리에서 노트를 끌어 편집기에 놓는 길. 트리의 끌기(dnd-kit)는 편집기를 모르므로
 * 열린 편집기가 여기에 받는 함수를 걸어 둔다.
 */
export interface NoteDropPoint {
  readonly x: number;
  readonly y: number;
}

type NoteDropTarget = (noteIds: readonly string[], point: NoteDropPoint) => boolean;

let target: NoteDropTarget | null = null;

export function registerNoteDropTarget(next: NoteDropTarget): () => void {
  target = next;
  return () => {
    if (target === next) target = null;
  };
}

/** 그 자리가 편집기 본문이면 노트 링크를 넣고 true. */
export function dropNotesAt(noteIds: readonly string[], point: NoteDropPoint): boolean {
  return target?.(noteIds, point) ?? false;
}
