import { create } from "zustand";

export type SaveStatus =
  | { readonly kind: "idle" }
  | { readonly kind: "saved"; readonly at: Date }
  | { readonly kind: "failed"; readonly detail: string };

interface SaveStatusState {
  readonly status: SaveStatus;
  setSaved(at: Date): void;
  setFailed(detail: string): void;
  reset(): void;
}

/** 저장됨은 잠깐 보이고 사라진다. 실패는 다음 저장이 될 때까지 남는다 */
const SAVED_VISIBLE_MS = 3000;

let timer: number | undefined;

/** 상태바의 저장 표시. 입력 중에는 바뀌지 않고, 저장이 끝나거나 실패할 때만 바뀐다. */
export const useSaveStatusStore = create<SaveStatusState>()((set, get) => ({
  status: { kind: "idle" },
  setSaved: (at) => {
    const status: SaveStatus = { kind: "saved", at };
    window.clearTimeout(timer);
    set({ status });
    timer = window.setTimeout(() => {
      if (get().status === status) set({ status: { kind: "idle" } });
    }, SAVED_VISIBLE_MS);
  },
  setFailed: (detail) => {
    window.clearTimeout(timer);
    set({ status: { kind: "failed", detail } });
  },
  reset: () => {
    window.clearTimeout(timer);
    set({ status: { kind: "idle" } });
  },
}));
