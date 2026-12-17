/**
 * 다른 노트의 제목 ID(설계서 8절 "깨진 링크"). 색인에 묻고 받은 결과를 기억해 표시를 다시 그리게 알린다.
 * 색인이 바뀌면(그 노트가 바뀌면) 잊고 다시 묻는다. 편집기 여럿이 함께 쓴다.
 */
const known = new Map<string, ReadonlySet<string> | null>();
const asking = new Set<string>();
const listeners = new Set<() => void>();
let watching = false;

function notify(): void {
  for (const listener of listeners) listener();
}

function watchIndex(): void {
  if (watching) return;
  watching = true;
  window.devnote.search.onUpdated(() => {
    known.clear();
    notify();
  });
}

function ask(noteId: string): void {
  if (asking.has(noteId)) return;
  asking.add(noteId);
  window.devnote.search
    .headingIds(noteId)
    .then((ids) => {
      known.set(noteId, ids === null ? null : new Set(ids));
      notify();
    })
    .catch(() => undefined)
    .finally(() => asking.delete(noteId));
}

/** 그 노트에 그 제목이 있나. 아직 모르면 묻고 undefined(묻는 동안은 깨진 것으로 보이지 않는다) */
export function headingExistsIn(noteId: string, headingId: string): boolean | undefined {
  watchIndex();
  if (!known.has(noteId)) {
    ask(noteId);
    return undefined;
  }
  const ids = known.get(noteId);
  return ids === null || ids === undefined ? undefined : ids.has(headingId);
}

export function onHeadingLinkStates(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
