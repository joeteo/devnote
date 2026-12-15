import { useEffect, useRef } from "react";

/**
 * 열린 노트를 새 파일 내용으로 다시 보이게 한다. 앱이 직접 바꾼 노트(버전 되돌리기)는 워처가 알리지 않으므로 이 길로 알린다.
 */
type Listener = (noteId: string, html: string, restoredImages: readonly string[]) => void;
const listeners = new Set<Listener>();

/** restoredImages: 노트와 함께 지난 장면으로 되돌린 이미지 */
export function requestNoteReload(noteId: string, html: string, restoredImages: readonly string[]): void {
  for (const listener of listeners) listener(noteId, html, restoredImages);
}

export function useNoteReload(noteId: string, onReload: (html: string, restoredImages: readonly string[]) => void): void {
  const latest = useRef(onReload);
  latest.current = onReload;
  useEffect(() => {
    const listener: Listener = (target, html, restoredImages) => {
      if (target === noteId) latest.current(html, restoredImages);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [noteId]);
}
