import { ipcMain } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";

/** 화면이 Vault 채널을 부르기 전에 묻는 곳. opened 는 Vault 열기가 끝나면(실패면 그 오류로) 끝난다 */
export function registerVaultOpenedChannel(opened: () => Promise<void>): () => void {
  ipcMain.handle(APP_CHANNEL.vaultOpened, () => opened());
  return () => ipcMain.removeHandler(APP_CHANNEL.vaultOpened);
}
