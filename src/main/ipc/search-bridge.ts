import { ipcMain, type BrowserWindow } from "electron";
import { SEARCH_CHANNEL, SEARCH_EVENT } from "@shared/ipc/contract.js";
import type { SearchOptions } from "@shared/search/index.js";
import type { SearchService } from "@main/search/search-service.js";
import { ipcText } from "./messages/index.js";

/** 검색 색인을 renderer 에 잇는다. 해제 함수를 돌려준다. */
export function registerSearchBridge(search: SearchService, windowOf: () => BrowserWindow | null): () => void {
  ipcMain.handle(SEARCH_CHANNEL.query, (_event, input: unknown, options: SearchOptions | undefined) => {
    if (typeof input !== "string") throw new Error(ipcText().queryNotString);
    return search.search(input, options);
  });
  ipcMain.handle(SEARCH_CHANNEL.backlinks, (_event, noteId: unknown) => {
    if (typeof noteId !== "string") throw new Error(ipcText().noteIdNotString);
    return search.backlinks(noteId);
  });
  ipcMain.handle(SEARCH_CHANNEL.headingIds, (_event, noteId: unknown) => {
    if (typeof noteId !== "string") throw new Error(ipcText().noteIdNotString);
    return search.headingIds(noteId);
  });
  ipcMain.handle(SEARCH_CHANNEL.rebuild, () => search.rebuild());
  ipcMain.handle(SEARCH_CHANNEL.unreadable, () => search.unreadable());
  const unsubscribe = search.onUpdated(() => windowOf()?.webContents.send(SEARCH_EVENT.updated));

  return () => {
    unsubscribe();
    for (const channel of Object.values(SEARCH_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
