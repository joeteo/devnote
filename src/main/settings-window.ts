import { BrowserWindow, ipcMain, screen, shell, type Rectangle } from "electron";
import { APP_CHANNEL, APP_EVENT, isSettingsSection, type NoteWindowRequest, type SettingsSection } from "@shared/ipc/contract.js";
import { SITE_ORIGIN } from "@shared/app-links.js";
import { appSettings, onAppSettingsChanged, updateAppSettings } from "@main/app-settings.js";
import { PRELOAD_FILE, loadRenderer } from "@main/renderer-entry.js";
import { followAppZoom, followSystemTheme, installAppMenu, windowChromeOptions } from "@main/window-chrome.js";

/**
 * 설정 창(설계서 9.2절). 노트 창과 대등한 별도 창이라 노트 창을 누르면 노트 창이 앞으로 온다.
 * 하나만 띄우고, 자리와 크기를 기억하고, 노트 창이 닫히면 함께 닫힌다.
 */

const DEFAULT_SIZE = { width: 820, height: 600 };
const MIN_SIZE = { width: 640, height: 420 };

let settingsWindow: BrowserWindow | null = null;

/** 기억한 자리가 지금 화면 어디에도 충분히 보이지 않으면(모니터를 뺐을 때) 노트 창 가운데 */
function initialBounds(noteWindow: BrowserWindow): Rectangle {
  const saved = appSettings().settingsWindowBounds;
  if (saved !== null) {
    const area = screen.getDisplayMatching(saved).workArea;
    const visibleWidth = Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x);
    const visibleHeight = Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y);
    if (visibleWidth >= 120 && visibleHeight >= 80) return saved;
  }
  const note = noteWindow.getBounds();
  const width = saved?.width ?? DEFAULT_SIZE.width;
  const height = saved?.height ?? DEFAULT_SIZE.height;
  return { x: Math.round(note.x + (note.width - width) / 2), y: Math.round(note.y + (note.height - height) / 2), width, height };
}

/** 사용법 칸(사이트 iframe)이 사이트 밖으로 가려 하면 막고 기본 브라우저로 연다 */
function keepHelpFrameOnSite(window: BrowserWindow): void {
  window.webContents.on("will-frame-navigate", (event) => {
    if (event.isMainFrame) return;
    const url = URL.parse(event.url);
    if (url !== null && url.origin === SITE_ORIGIN) return;
    event.preventDefault();
    if (url !== null && (url.protocol === "https:" || url.protocol === "http:")) void shell.openExternal(url.href);
  });
}

/** 설정 창을 연다. section 을 주면 그 분류를 보인다(열려 있던 창도 바꾼다) */
export function openSettingsWindow(noteWindow: BrowserWindow, section: SettingsSection | null = null): void {
  if (settingsWindow !== null && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.focus();
    if (section !== null) settingsWindow.webContents.send(APP_EVENT.showSettingsSection, section);
    return;
  }
  const window = new BrowserWindow({
    ...initialBounds(noteWindow),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    ...windowChromeOptions(),
    webPreferences: { preload: PRELOAD_FILE, contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  settingsWindow = window;
  installAppMenu(window);
  keepHelpFrameOnSite(window);
  followSystemTheme(window);
  followAppZoom(window);
  window.on("close", () => {
    // 최대화한 채 닫으면 되돌린 크기를 기억한다
    void updateAppSettings({ settingsWindowBounds: window.getNormalBounds() });
  });
  window.on("closed", () => {
    if (settingsWindow === window) settingsWindow = null;
  });
  void loadRenderer(window, section === null ? { screen: "settings" } : { screen: "settings", section });
}

export function closeSettingsWindow(): void {
  if (settingsWindow !== null && !settingsWindow.isDestroyed()) settingsWindow.close();
}

/** 열린 창 모두(창 없는 일 제외)에 설정이 바뀌었다고 알린다 */
export function broadcastSettingsChanged(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(APP_EVENT.settingsChanged);
  }
}

/** 설정 창 열기·노트 창에 일 맡기기 채널과, 앱 설정이 바뀔 때 알리기 */
export function registerSettingsWindowChannels(noteWindowOf: () => BrowserWindow | null): () => void {
  ipcMain.handle(APP_CHANNEL.openSettings, (_event, section: unknown) => {
    const noteWindow = noteWindowOf();
    if (noteWindow !== null) openSettingsWindow(noteWindow, isSettingsSection(section) ? section : null);
  });
  ipcMain.handle(APP_CHANNEL.askNoteWindow, (_event, request: NoteWindowRequest) => {
    const noteWindow = noteWindowOf();
    if (noteWindow === null || noteWindow.isDestroyed()) return;
    if (request.kind === "showWhatsNew") noteWindow.focus();
    noteWindow.webContents.send(APP_EVENT.noteWindowRequest, request);
  });
  const stop = onAppSettingsChanged(broadcastSettingsChanged);
  return () => {
    stop();
    ipcMain.removeHandler(APP_CHANNEL.openSettings);
    ipcMain.removeHandler(APP_CHANNEL.askNoteWindow);
  };
}
