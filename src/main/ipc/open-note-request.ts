import { ipcMain, type BrowserWindow } from "electron";
import { APP_CHANNEL, APP_EVENT } from "@shared/ipc/contract.js";

/**
 * "이 노트를 열어 달라"(MCP open_in_app, 설계서 11.5절).
 * 받아 두고 창에 알린다. 창이 아직 없으면 renderer 가 뜬 뒤 꺼내 간다.
 */

let pending: string | null = null;

export function registerOpenNoteRequestChannel(): void {
  ipcMain.handle(APP_CHANNEL.takeOpenNoteRequest, () => {
    const noteId = pending;
    pending = null;
    return noteId;
  });
}

/** 열 노트를 받아 두고 창에 알린다 */
export function receiveOpenNoteRequest(noteId: string | null, window: BrowserWindow | null): void {
  if (noteId === null) return;
  pending = noteId;
  if (window !== null && !window.isDestroyed()) window.webContents.send(APP_EVENT.openNoteRequested);
}
