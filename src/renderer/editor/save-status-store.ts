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

/** 상태바의 저장 표시. 입력 중에는 바뀌지 않고, 저장이 끝나거나 실패할 때만 바뀐다. */
export const useSaveStatusStore = create<SaveStatusState>()((set) => ({
  status: { kind: "idle" },
  setSaved: (at) => set({ status: { kind: "saved", at } }),
  setFailed: (detail) => set({ status: { kind: "failed", detail } }),
  reset: () => set({ status: { kind: "idle" } }),
}));
