import { ipcMain, shell } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { ipcText } from "./messages/index.js";

const OPENABLE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** 본문 링크를 앱 밖에서 연다. 파일·스크립트 주소는 열지 않는다. */
export function isOpenableExternalUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return OPENABLE_PROTOCOLS.has(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function registerExternalLinkChannel(): () => void {
  ipcMain.handle(APP_CHANNEL.openExternal, async (_event, url: unknown) => {
    if (!isOpenableExternalUrl(url)) throw new Error(ipcText().unopenableUrl);
    await shell.openExternal(url);
  });
  return () => ipcMain.removeHandler(APP_CHANNEL.openExternal);
}
