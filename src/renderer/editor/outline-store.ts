import { create } from "zustand";

/** 목차 한 줄. level 은 제목 1·2·3 = 1·2·3. */
export interface OutlineHeading {
  readonly pos: number;
  readonly level: 1 | 2 | 3;
  readonly text: string;
}

interface OutlineState {
  /** 열린 노트가 없으면 null */
  readonly headings: readonly OutlineHeading[] | null;
  /** 지금 화면 맨 위에 걸친 구간의 제목 번호. 첫 제목 위면 -1 */
  readonly active: number;
  /** 그 제목으로 화면을 옮긴다. 편집기가 건다. */
  readonly jump: ((index: number) => void) | null;
  publish(headings: readonly OutlineHeading[] | null, jump: ((index: number) => void) | null): void;
  setActive(index: number): void;
}

/** 편집기의 제목 목록. 우측 목차 패널이 읽는다. */
export const useOutlineStore = create<OutlineState>()((set) => ({
  headings: null,
  active: -1,
  jump: null,
  publish: (headings, jump) => set({ headings, jump }),
  setActive: (active) => set((state) => (state.active === active ? state : { active })),
}));
