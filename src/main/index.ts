import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app } from "electron";
import { registerAssetScheme, serveAssets } from "@main/ipc/asset-protocol.js";
import { guardWindowClose, registerCloseGuardChannel } from "@main/ipc/close-guard.js";
import { registerExternalLinkChannel } from "@main/ipc/external-link.js";
import { registerVaultBridge } from "@main/ipc/vault-bridge.js";
import { openVault, type VaultSession } from "@main/vault/index.js";
import { followSystemTheme, installAppMenu, windowChromeOptions } from "@main/window-chrome.js";

const currentDirectory = dirname(fileURLToPath(import.meta.url));

let mainWindow: BrowserWindow | null = null;
let vault: VaultSession | null = null;
let disposeBridge: (() => void) | null = null;
let disposeAssets: (() => void) | null = null;

registerAssetScheme();

// 시험마다 깨끗한 프로필(도구 설정 같은 localStorage)로 띄운다. app ready 전에 정해야 한다.
const userDataOverride = process.env["DEVNOTE_USER_DATA"];
if (userDataOverride !== undefined) app.setPath("userData", userDataOverride);

/**
 * M8 에서 첫 실행 시 위치를 고르게 한다. 그 전까지는 문서 폴더를 쓴다.
 * 개발 중에는 DEVNOTE_VAULT 로 시험용 Vault 를 가리킨다.
 */
function defaultVaultRoot(): string {
  return process.env["DEVNOTE_VAULT"] ?? join(app.getPath("documents"), "DevNote");
}

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    ...windowChromeOptions(),
    webPreferences: {
      preload: join(currentDirectory, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  window.once("ready-to-show", () => window.show());
  installAppMenu(window);
  followSystemTheme(window);
  guardWindowClose(window);
  window.on("closed", () => {
    if (window === mainWindow) mainWindow = null;
  });

  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devServerUrl === undefined) {
    void window.loadFile(join(currentDirectory, "../renderer/index.html"));
  } else {
    void window.loadURL(devServerUrl);
  }

  return window;
}

void app.whenReady().then(async () => {
  vault = await openVault(defaultVaultRoot());
  disposeBridge = registerVaultBridge(vault, () => mainWindow);
  disposeAssets = serveAssets(vault.layout);
  registerCloseGuardChannel();
  registerExternalLinkChannel();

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
  if (vault === null) return;

  const closing = vault;
  vault = null;
  event.preventDefault();

  disposeBridge?.();
  disposeBridge = null;
  disposeAssets?.();
  disposeAssets = null;

  void closing.close().finally(() => app.quit());
});
