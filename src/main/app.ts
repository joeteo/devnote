import { join } from "node:path";
import { BrowserWindow, app } from "electron";
import { registerAssetScheme } from "@main/ipc/asset-protocol.js";
import { guardWindowClose, registerCloseGuardChannel } from "@main/ipc/close-guard.js";
import { registerExternalLinkChannel } from "@main/ipc/external-link.js";
import { registerClaudeCodeChannel } from "@main/ipc/claude-code-bridge.js";
import { registerAboutChannel } from "@main/ipc/about-bridge.js";
import { appSettings, loadAppSettings, registerSettingsChannel, updateAppSettings } from "@main/app-settings.js";
import { trashItem } from "@main/system-trash.js";
import { VaultHost } from "@main/vault-host.js";
import { PRELOAD_FILE, loadRenderer } from "@main/renderer-entry.js";
import { followSystemTheme, installAppMenu, windowChromeOptions } from "@main/window-chrome.js";

let mainWindow: BrowserWindow | null = null;

/**
 * 열 Vault. DEVNOTE_VAULT(시험) > 설정 창에서 고른 폴더 > 기본 위치.
 * 기본 위치는 설치판이 문서 폴더, 개발 모드가 코드 폴더 안 .dev-vault(git 이 추적하지 않는다). M8 에서 첫 실행 때 고르게 한다.
 */
function vaultRoot(): string {
  const override = process.env["DEVNOTE_VAULT"];
  if (override !== undefined) return override;
  const chosen = appSettings().vaultPath;
  if (chosen !== null) return chosen;
  return app.isPackaged ? join(app.getPath("documents"), "DevNote") : join(app.getAppPath(), ".dev-vault");
}

function createMainWindow(): BrowserWindow {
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
  guardWindowClose(window);
  window.on("closed", () => {
    if (window === mainWindow) mainWindow = null;
  });

  void loadRenderer(window);

  return window;
}

const host = new VaultHost(trashItem, () => mainWindow);

/** 앱으로 띄운다(창·Vault·IPC). */
export function startApp(): void {
  registerAssetScheme();

  // 시험마다 깨끗한 프로필(도구 설정 같은 localStorage)로 띄운다. app ready 전에 정해야 한다.
  const userDataOverride = process.env["DEVNOTE_USER_DATA"];
  if (userDataOverride !== undefined) app.setPath("userData", userDataOverride);

  // 앱은 하나만 띄운다. 열린 Vault 가 하나여야 MCP 가 보는 Vault 와 화면이 늘 같다. 또 실행하면 떠 있는 창을 앞으로
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (mainWindow === null) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    await loadAppSettings();
    const root = vaultRoot();
    await host.open(root);
    // MCP 서버는 앱 설정의 Vault 를 따라간다. 기본 위치로 열었어도 그 위치를 적어 둔다(시험용 DEVNOTE_VAULT 는 적지 않는다)
    if (process.env["DEVNOTE_VAULT"] === undefined && appSettings().vaultPath === null) await updateAppSettings({ vaultPath: root });
    host.registerChannels();
    registerCloseGuardChannel();
    registerExternalLinkChannel();
    registerSettingsChannel();
    registerClaudeCodeChannel();
    registerAboutChannel();

    mainWindow = createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  // 대기 중인 자동 커밋을 흘려보내고 워처를 닫는다.
  app.on("before-quit", (event) => {
    if (host.current === null) return;
    event.preventDefault();
    void host.close().finally(() => app.quit());
  });
}
