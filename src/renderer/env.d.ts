import type { DevNoteApi } from "@shared/ipc/contract.js";

declare global {
  interface Window {
    readonly devnote: DevNoteApi;
  }
}

export {};
