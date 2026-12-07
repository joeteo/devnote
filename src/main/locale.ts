import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, ipcMain } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { isLocale, matchLocale, setActiveLocale, type Locale } from "@shared/i18n/index.js";
import type { AppSettings } from "@shared/app-settings.js";

/**
 * Windows 설치 창에서 고른 언어. 설치 파일이 설치 폴더에 적어 둔다(resources/installer.nsh).
 * 설정에 언어가 없을 때(첫 실행)만 본다. 설정에 언어가 있으면 설치 창도 그 언어로 뜨고 언어를 묻지 않는다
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

/** 0.1 판의 언어. 그 판은 한국어뿐이었다 */
const VERSION_01_LOCALE: Locale = "ko";

/**
 * 화면 언어: 설정 > 설치 창에서 고른 언어 > 0.1 판을 쓰던 PC 면 한국어 > OS 언어.
 * 0.1 판을 쓰던 PC 가 설치 창 없이 자동 업데이트로 올라오면 쓰던 한국어로 이어 간다
 */
export function resolveLocale(settings: AppSettings, beforeLanguages: boolean): Locale {
  return settings.language ?? installerLanguage() ?? (beforeLanguages ? VERSION_01_LOCALE : matchLocale(app.getPreferredSystemLanguages()));
}

/** main 의 언어를 정한다. 설정을 읽은 뒤, 설정이 바뀔 때마다 부른다. beforeLanguages: 설정 파일을 0.1 판이 썼다 */
export function applyLocale(settings: AppSettings, beforeLanguages: boolean): Locale {
  const locale = resolveLocale(settings, beforeLanguages);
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
