import { ipcMain, type BrowserWindow } from "electron";
import { APP_CHANNEL, APP_EVENT } from "@shared/ipc/contract.js";

/** renderer 가 답하지 않아도 이 시간이 지나면 닫는다. 창이 영영 안 닫히는 일을 막는다. */
const CLOSE_TIMEOUT_MS = 5000;

const releaseByWebContents = new Map<number, () => void>();

/** 앱 전체에서 한 번 등록한다. renderer 의 "닫아도 된다" 응답을 해당 창에 전달한다. */
export function registerCloseGuardChannel(): () => void {
  ipcMain.handle(APP_CHANNEL.readyToClose, (event) => {
    releaseByWebContents.get(event.sender.id)?.();
  });
  return () => ipcMain.removeHandler(APP_CHANNEL.readyToClose);
}

/** 창을 닫기 전에 renderer 에 미저장 변경을 저장할 기회를 준다. */
export function guardWindowClose(window: BrowserWindow): void {
  const webContentsId = window.webContents.id;
  let released = false;
  let timer: NodeJS.Timeout | undefined;

  const release = (): void => {
    if (released) return;
    released = true;
    clearTimeout(timer);
    releaseByWebContents.delete(webContentsId);
    if (!window.isDestroyed()) window.close();
  };

  releaseByWebContents.set(webContentsId, release);

  window.on("close", (event) => {
    if (released) return;
    event.preventDefault();
    if (timer !== undefined) return;
    window.webContents.send(APP_EVENT.beforeClose);
    timer = setTimeout(release, CLOSE_TIMEOUT_MS);
  });

  window.on("closed", () => releaseByWebContents.delete(webContentsId));
}
