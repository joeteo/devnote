import { create } from "zustand";

export type ZoomTarget = "app" | "body";

interface ZoomStatusState {
  /** 상태바에 보일 배율. 비면 보이지 않는다 */
  readonly shown: readonly ZoomTarget[];
  show(targets: readonly ZoomTarget[]): void;
}

/** 배율은 바꾼 순간에만 잠깐 보인다 */
const VISIBLE_MS = 3000;

let timer: number | undefined;

export const useZoomStatusStore = create<ZoomStatusState>()((set) => ({
  shown: [],
  show: (targets) => {
    window.clearTimeout(timer);
    set({ shown: targets });
    timer = window.setTimeout(() => set({ shown: [] }), VISIBLE_MS);
  },
}));
