import { useEffect, useRef } from "react";

/**
 * 열린 노트를 새 파일 내용으로 다시 보이게 한다. 앱이 직접 바꾼 노트(버전 되돌리기)는 워처가 알리지 않으므로 이 길로 알린다.
 */
type Listener = (noteId: string, html: string) => void;
const listeners = new Set<Listener>();

export function requestNoteReload(noteId: string, html: string): void {
  for (const listener of listeners) listener(noteId, html);
}

export function useNoteReload(noteId: string, onReload: (html: string) => void): void {
  const latest = useRef(onReload);
  latest.current = onReload;
  useEffect(() => {
    const listener: Listener = (target, html) => {
      if (target === noteId) latest.current(html);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [noteId]);
}
