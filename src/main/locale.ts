import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, ipcMain } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { isLocale, matchLocale, setActiveLocale, type Locale } from "@shared/i18n/index.js";
import type { AppSettings } from "@shared/app-settings.js";

/**
 * Windows 설치 창에서 고른 언어. 설치 파일이 설치 폴더에 적어 둔다(resources/installer.nsh).
 * 설정에 언어가 없을 때(첫 실행)만 본다
 */
const INSTALLER_LANGUAGE_FILE = "installer-language";

function installerLanguage(): Locale | null {
  if (!app.isPackaged || process.platform !== "win32") return null;
  try {
    const value = readFileSync(join(dirname(process.execPath), INSTALLER_LANGUAGE_FILE), "utf8").trim();
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

/** 화면 언어: 설정 > 설치 창에서 고른 언어 > OS 언어 */
export function resolveLocale(settings: AppSettings): Locale {
  return settings.language ?? installerLanguage() ?? matchLocale(app.getPreferredSystemLanguages());
}

/** main 의 언어를 정한다. 설정을 읽은 뒤, 설정이 바뀔 때마다 부른다 */
export function applyLocale(settings: AppSettings): Locale {
  const locale = resolveLocale(settings);
  setActiveLocale(locale);
  return locale;
}

/** preload 가 화면을 그리기 전에 언어를 묻는다 */
export function registerLocaleChannel(current: () => Locale): () => void {
  const answer = (event: Electron.IpcMainEvent): void => {
    event.returnValue = current();
  };
  ipcMain.on(APP_CHANNEL.locale, answer);
  return () => ipcMain.off(APP_CHANNEL.locale, answer);
}
