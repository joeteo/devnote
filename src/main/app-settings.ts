import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, ipcMain, nativeTheme } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings, writtenBeforeLanguages, type AppSettings } from "@shared/app-settings.js";
import { activeLocale } from "@shared/i18n/index.js";
import { applyLocale, registerLocaleChannel } from "./locale.js";

/** 이 PC 의 앱 설정. 노트(Vault)와 따로, 사용자 프로필 폴더의 settings.json 에 둔다. */
const settingsFile = (): string => join(app.getPath("userData"), "settings.json");

let current: AppSettings = DEFAULT_APP_SETTINGS;
/** 이 PC 의 설정 파일이 0.1 판이 쓴 것이다(언어를 정할 때 본다, main/locale.ts) */
let beforeLanguages = false;
/** 이번 실행 전에 설정 파일이 있었다. 없었으면 처음 설치다(main/whats-new.ts) */
let existedAtStart = false;
const listeners = new Set<(settings: AppSettings) => void>();

/** 설정이 바뀌면 불린다(업데이트 켜기·끄기). 해제 함수를 돌려준다 */
export function onAppSettingsChanged(listener: (settings: AppSettings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface SavedAppSettings {
  readonly settings: AppSettings;
  /** 언어 고르기가 생기기 전 판(0.1)이 쓴 설정 파일이다 */
  readonly beforeLanguages: boolean;
  /** 설정 파일이 있었다 */
  readonly existed: boolean;
}

/** 저장된 설정을 읽기만 한다. 없거나 깨졌으면 기본값. 창 없는 일은 임시 프로필로 바꾸기 전에 이것으로 원래 언어를 얻는다 */
export function readSavedAppSettings(): SavedAppSettings {
  try {
    const saved: unknown = JSON.parse(readFileSync(settingsFile(), "utf8"));
    return { settings: normalizeAppSettings(saved), beforeLanguages: writtenBeforeLanguages(saved), existed: true };
  } catch {
    return { settings: DEFAULT_APP_SETTINGS, beforeLanguages: false, existed: false };
  }
}

export async function loadAppSettings(): Promise<AppSettings> {
  ({ settings: current, beforeLanguages, existed: existedAtStart } = readSavedAppSettings());
  nativeTheme.themeSource = current.theme;
  applyLocale(current, beforeLanguages);
  return current;
}

export function appSettings(): AppSettings {
  return current;
}

/** 이번 실행 전에 설정 파일이 있었다(loadAppSettings 가 읽은 때) */
export function settingsExistedAtStart(): boolean {
  return existedAtStart;
}

/** 바꾼 항목만 받는다. 테마는 창 버튼 색까지 바로 따라간다(window-chrome 이 nativeTheme 를 듣는다). */
export async function updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  current = normalizeAppSettings({ ...current, ...patch });
  nativeTheme.themeSource = current.theme;
  applyLocale(current, beforeLanguages);
  await writeFile(settingsFile(), `${JSON.stringify(current, null, 2)}\n`, "utf8");
  for (const listener of listeners) listener(current);
  return current;
}

export function registerSettingsChannel(): () => void {
  ipcMain.handle(APP_CHANNEL.settings, () => current);
  ipcMain.handle(APP_CHANNEL.updateSettings, (_event, patch: Partial<AppSettings>) => updateAppSettings(patch));
  const removeLocaleChannel = registerLocaleChannel(activeLocale);
  return () => {
    removeLocaleChannel();
    ipcMain.removeHandler(APP_CHANNEL.settings);
    ipcMain.removeHandler(APP_CHANNEL.updateSettings);
  };
}
