import { useRef, useState } from "react";

/**
 * 코드만으로 고치는 다이어그램(WaveDrom)의 되돌리기. 이어 친 글자는 한 단계로 묶고, 필드 고치기는 한 번이 한 단계다.
 * 코드 칸에 값을 넣으면 브라우저의 되돌리기 기록이 끊기므로 코드 칸 안에서도 이 기록을 쓴다.
 */

const TYPING_PAUSE_MS = 1000;

export interface CodeHistory {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** typing 이면 잠깐 사이에 이어 친 글자를 한 단계로 묶는다 */
  record(next: string, typing: boolean): void;
  undo(): void;
  redo(): void;
}

export function useCodeHistory(code: string, setCode: (code: string) => void): CodeHistory {
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const lastTyping = useRef(0);
  const [, setVersion] = useState(0);
  const changed = (): void => setVersion((version) => version + 1);

  return {
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    record(next, typing) {
      if (next === code) return;
      const now = Date.now();
      if (!typing || now - lastTyping.current > TYPING_PAUSE_MS) past.current.push(code);
      lastTyping.current = typing ? now : 0;
      future.current = [];
      setCode(next);
      changed();
    },
    undo() {
      const previous = past.current.pop();
      if (previous === undefined) return;
      future.current.push(code);
      lastTyping.current = 0;
      setCode(previous);
      changed();
    },
    redo() {
      const next = future.current.pop();
      if (next === undefined) return;
      past.current.push(code);
      lastTyping.current = 0;
      setCode(next);
      changed();
    },
  };
}
