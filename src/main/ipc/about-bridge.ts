import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app, ipcMain } from "electron";
import { APP_CHANNEL, UPDATE_CHANNEL, UPDATE_EVENT } from "@shared/ipc/contract.js";
import type { AboutInfo } from "@shared/app-update.js";
import { LICENSE_BUNDLE_FILE, type LicenseBundle } from "@shared/third-party-notices.js";
import { appSettings, onAppSettingsChanged } from "@main/app-settings.js";
import { UpdateService } from "@main/update/update-service.js";

const PLATFORM_NAMES: Readonly<Record<string, string>> = { win32: "Windows", darwin: "macOS", linux: "Linux" };

/** 화면 빌드가 낸 라이선스 묶음(scripts/third-party-notices.ts). 개발 서버로 띄우면 없다 */
const licenseFile = join(dirname(fileURLToPath(import.meta.url)), "../renderer", LICENSE_BUNDLE_FILE);

async function readLicenses(): Promise<LicenseBundle | null> {
  try {
    return JSON.parse(await readFile(licenseFile, "utf8")) as LicenseBundle;
  } catch {
    return null;
  }
}

export interface AboutChannel {
  /** 앱을 끄기 직전에 부른다. 끌 때 업데이트를 설치할지 정한다(UpdateService.prepareQuit) */
  readonly prepareQuit: () => Promise<void>;
  readonly dispose: () => void;
}

/** 설정 "정보": 앱 버전, 라이선스, 업데이트 */
export function registerAboutChannel(): AboutChannel {
  const updates = new UpdateService((state) => {
    for (const window of BrowserWindow.getAllWindows()) window.webContents.send(UPDATE_EVENT.changed, state);
  });
  updates.setAutomatic(appSettings().autoUpdate);
  let automatic = appSettings().autoUpdate;
  const stopWatching = onAppSettingsChanged((settings) => {
    if (settings.autoUpdate === automatic) return;
    automatic = settings.autoUpdate;
    updates.setAutomatic(automatic);
  });

  ipcMain.handle(APP_CHANNEL.about, (): AboutInfo => ({ version: app.getVersion(), platform: PLATFORM_NAMES[process.platform] ?? process.platform }));
  ipcMain.handle(APP_CHANNEL.licenses, () => readLicenses());
  ipcMain.handle(UPDATE_CHANNEL.state, () => updates.current());
  ipcMain.handle(UPDATE_CHANNEL.check, () => updates.check());
  ipcMain.handle(UPDATE_CHANNEL.install, () => updates.install());
  return {
    prepareQuit: () => updates.prepareQuit(),
    dispose: () => {
      stopWatching();
      updates.dispose();
      for (const channel of [APP_CHANNEL.about, APP_CHANNEL.licenses, UPDATE_CHANNEL.state, UPDATE_CHANNEL.check, UPDATE_CHANNEL.install]) ipcMain.removeHandler(channel);
    },
  };
}
