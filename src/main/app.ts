import { BrowserWindow, app } from "electron";
import { registerAssetScheme } from "@main/ipc/asset-protocol.js";
import { guardWindowClose, registerCloseGuardChannel } from "@main/ipc/close-guard.js";
import { registerExternalLinkChannel } from "@main/ipc/external-link.js";
import { openNewWindowsInBrowser } from "@main/new-windows.js";
import { receiveOpenNoteRequest, registerOpenNoteRequestChannel } from "@main/ipc/open-note-request.js";
import { openNoteHandoffOf, openNoteRequestOf, type OpenNoteHandoff } from "@shared/open-note.js";
import { registerAiToolsChannel } from "@main/ipc/ai-tools-bridge.js";
import { registerAboutChannel } from "@main/ipc/about-bridge.js";
import { registerClipboardChannel } from "@main/ipc/clipboard-bridge.js";
import { appSettings, loadAppSettings, registerSettingsChannel, updateAppSettings } from "@main/app-settings.js";
import { noteLaunch, registerWhatsNewChannel } from "@main/whats-new.js";
import { activeLocale } from "@shared/i18n/index.js";
import { registerStartupChannel, vaultToOpen } from "@main/vault-choice.js";
import { trashItem } from "@main/system-trash.js";
import { deferToRunningInstall } from "@main/update/install-wait.js";
import { VaultHost } from "@main/vault-host.js";
import { PRELOAD_FILE, loadRenderer } from "@main/renderer-entry.js";
import { followAppZoom, followSystemTheme, installAppMenu, windowChromeOptions } from "@main/window-chrome.js";
import { closeSettingsWindow, registerSettingsWindowChannels } from "@main/settings-window.js";

let mainWindow: BrowserWindow | null = null;

/** welcome: 열 Vault 가 없어 첫 화면을 띄운다(index.html 이 앱 뼈대를 그리지 않는다) */
function createMainWindow(welcome: boolean): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    ...windowChromeOptions(),
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // 숨긴 채 만들고 ready-to-show 를 기다리면, 다른 창에 가려진 숨은 창을 Windows 의 Chromium 이 그리지 않아
  // 신호가 끝내 오지 않을 때가 있다. 처음부터 보이게 만들고(바탕색은 테마 색) 앞으로 가져온다.
  window.moveTop();
  window.focus();
  installAppMenu(window);
  followSystemTheme(window);
  followAppZoom(window);
  guardWindowClose(window);
  window.on("closed", () => {
    if (window === mainWindow) mainWindow = null;
    closeSettingsWindow();
  });

  void loadRenderer(window, welcome ? { screen: "welcome" } : {});

  return window;
}

const host = new VaultHost(trashItem, () => mainWindow);
/** 끄기 직전에 끌 때 업데이트를 설치할지 정한다. 정보 채널을 등록하면 채운다 */
let prepareUpdateOnQuit: (() => Promise<void>) | null = null;

/** 앱으로 띄운다(창·Vault·IPC). */
export function startApp(): void {
  registerAssetScheme();

  // 시험마다 깨끗한 프로필(도구 설정 같은 localStorage)로 띄운다. app ready 전에 정해야 한다.
  const userDataOverride = process.env["DEVNOTE_USER_DATA"];
  if (userDataOverride !== undefined) app.setPath("userData", userDataOverride);

  // 앱은 하나만 띄운다. 열린 Vault 가 하나여야 MCP 가 보는 Vault 와 화면이 늘 같다. 또 실행하면 떠 있는 창을 앞으로
  // 열 노트(MCP open_in_app)는 잠금에 실어 떠 있는 앱에 넘긴다
  const openNote = openNoteRequestOf(process.argv);
  const handoff: OpenNoteHandoff | undefined = openNote === null ? undefined : { openNote };
  if (!app.requestSingleInstanceLock(handoff)) {
    app.quit();
    return;
  }
  app.on("second-instance", (_event, _argv, _directory, data) => {
    if (mainWindow === null) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    receiveOpenNoteRequest(openNoteHandoffOf(data), mainWindow);
  });
  receiveOpenNoteRequest(openNote, null);

  void app.whenReady().then(async () => {
    // 끌 때 시작한 업데이트 설치가 아직 돌면 창을 띄우지 않는다. 설치가 끝나면 새 판이 열린다
    if (await deferToRunningInstall()) {
      app.quit();
      return;
    }
    await loadAppSettings();
    // 처음 실행: 정한 언어(설치 창에서 고른 언어·OS 언어)를 설정에 적어 둔다. 뒤에 업데이트가 설치 폴더의 표시를 바꿔도 언어가 그대로다
    if (appSettings().language === null) await updateAppSettings({ language: activeLocale() });
    await noteLaunch();
    // 열 Vault 가 없으면 Vault 없이 창을 띄우고 첫 화면에서 고른다(설계서 13절).
    // 있으면 여는 동안 창을 먼저 띄운다. 화면은 Vault 채널 앞에서 열기를 기다린다(설계서 12.2절)
    const root = vaultToOpen();
    if (root !== null) void host.open(root);
    registerStartupChannel(() => host.hasVault, () => mainWindow);
    host.registerChannels();
    registerCloseGuardChannel();
    registerOpenNoteRequestChannel();
    registerExternalLinkChannel();
    openNewWindowsInBrowser();
    registerSettingsChannel();
    registerSettingsWindowChannels(() => mainWindow);
    registerAiToolsChannel();
    prepareUpdateOnQuit = registerAboutChannel().prepareQuit;
    registerWhatsNewChannel();
    registerClipboardChannel();

    mainWindow = createMainWindow(root === null);
  });

  // 창 하나짜리 앱이라 창을 닫으면 끝낸다(창 닫기 확인도 "DevNote 를 종료할까요?" 로 묻는다). macOS 도 같다
  app.on("window-all-closed", () => app.quit());

  // 끝낼 때는 창을 먼저 닫아 편집 중인 내용을 저장하게 하고(창 닫기 확인), 창이 닫힌 뒤 Vault 를 닫는다.
  // Vault 를 닫을 때 대기 중인 자동 커밋을 흘려보내고 워처를 닫는다. 마지막으로 끌 때 업데이트를 설치할지 정한다(한 번만)
  app.on("before-quit", (event) => {
    if (mainWindow !== null && !mainWindow.isDestroyed()) {
      event.preventDefault();
      mainWindow.close();
      return;
    }
    if (host.hasVault) {
      event.preventDefault();
      void host.close().finally(() => app.quit());
      return;
    }
    const prepare = prepareUpdateOnQuit;
    if (prepare === null) return;
    prepareUpdateOnQuit = null;
    event.preventDefault();
    void prepare().finally(() => app.quit());
  });
}
