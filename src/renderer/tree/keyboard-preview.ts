import { useEffect, useMemo, useRef } from "react";
import type { TreeNoteNode } from "@shared/ipc/contract.js";

/** 방향키를 멈추고 이만큼 지나면 고른 노트를 본문에 보인다. 키를 누르고 있으면 지나가는 노트는 열지 않는다 */
export const KEYBOARD_PREVIEW_MS = 150;

export interface DelayedOpen<T> {
  /** null(폴더 노트가 없는 폴더 줄)이면 본문을 그대로 두고 기다리던 것만 거둔다 */
  schedule(item: T | null): void;
  cancel(): void;
}

/** 마지막으로 고른 것만 delay 뒤에 연다. 그 전에 다시 고르면 앞의 것은 열지 않는다 */
export function createDelayedOpen<T>(open: (item: T) => void, delay: number): DelayedOpen<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    schedule(item) {
      cancel();
      if (item === null) return;
      timer = setTimeout(() => {
        timer = undefined;
        open(item);
      }, delay);
    },
    cancel,
  };
}

/**
 * 트리에서 방향키로 노트를 옮겨 가면 Enter 없이 본문에 보인다(메모 앱처럼 훑어보기).
 * 잠깐 지나간 노트는 열지 않아 본문을 다시 그리지 않고 뒤로·앞으로 기록에도 남지 않는다.
 */
export function useKeyboardPreview(open: (note: TreeNoteNode) => void): DelayedOpen<TreeNoteNode> {
  const openRef = useRef(open);
  openRef.current = open;
  const preview = useMemo(() => createDelayedOpen<TreeNoteNode>((note) => openRef.current(note), KEYBOARD_PREVIEW_MS), []);
  useEffect(() => preview.cancel, [preview]);
  return preview;
}
