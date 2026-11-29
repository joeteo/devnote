import { ipcMain, type BrowserWindow } from "electron";
import { APP_CHANNEL, APP_EVENT } from "@shared/ipc/contract.js";

/** renderer 가 닫기 요청을 받았다고 답하지 않으면 이 시간 뒤 닫는다. 멈춘 renderer 때문에 창이 안 닫히는 일을 막는다. */
const CLOSE_TIMEOUT_MS = 5000;

interface CloseGuard {
  hold(): void;
  answer(proceed: boolean): void;
}

const guardByWebContents = new Map<number, CloseGuard>();

/** 앱 전체에서 한 번 등록한다. renderer 의 응답을 해당 창에 전달한다. */
export function registerCloseGuardChannel(): () => void {
  ipcMain.handle(APP_CHANNEL.closeHold, (event) => {
    guardByWebContents.get(event.sender.id)?.hold();
  });
  ipcMain.handle(APP_CHANNEL.readyToClose, (event, proceed: unknown) => {
    guardByWebContents.get(event.sender.id)?.answer(proceed !== false);
  });
  return () => {
    ipcMain.removeHandler(APP_CHANNEL.closeHold);
    ipcMain.removeHandler(APP_CHANNEL.readyToClose);
  };
}

/**
 * 창을 닫기 전에 renderer 에 미저장 변경을 저장할 기회를 준다.
 * renderer 는 사용자에게 물을 수 있고, 취소하면 창은 그대로 남는다.
 */
export function guardWindowClose(window: BrowserWindow): void {
  const webContentsId = window.webContents.id;
  let released = false;
  let asking = false;
  let timer: NodeJS.Timeout | undefined;

  const release = (): void => {
    if (released) return;
    released = true;
    clearTimeout(timer);
    guardByWebContents.delete(webContentsId);
    if (!window.isDestroyed()) window.close();
  };

  guardByWebContents.set(webContentsId, {
    hold: () => clearTimeout(timer),
    answer: (proceed) => {
      clearTimeout(timer);
      asking = false;
      if (proceed) release();
    },
  });

  window.on("close", (event) => {
    if (released) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    window.webContents.send(APP_EVENT.beforeClose);
    timer = setTimeout(release, CLOSE_TIMEOUT_MS);
  });

  window.on("closed", () => guardByWebContents.delete(webContentsId));
}
