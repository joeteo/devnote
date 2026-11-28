import { contextBridge } from "electron";

/** M1 에서 Vault API 가 여기에 붙는다. */
const api = {
  version: "0.0.1",
} as const;

contextBridge.exposeInMainWorld("devnote", api);

export type DevNoteApi = typeof api;
