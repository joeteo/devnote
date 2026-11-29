import { create } from "zustand";
import type { TreeKey } from "../tree/tree-model.js";

/** 내보내기 창. 범위는 트리에서 고른 항목(키)으로 받는다 */
interface ExportState {
  readonly keys: readonly TreeKey[] | null;
  open(keys: readonly TreeKey[]): void;
  close(): void;
}

export const useExportStore = create<ExportState>()((set) => ({
  keys: null,
  open: (keys) => set({ keys: keys.length === 0 ? null : keys }),
  close: () => set({ keys: null }),
}));
