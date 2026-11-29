import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, rename } from "node:fs/promises";
import { basename } from "node:path";
import { BrowserWindow, app, shell } from "electron";
import { registerAssetScheme, serveAssets } from "@main/ipc/asset-protocol.js";
import { guardWindowClose, registerCloseGuardChannel } from "@main/ipc/close-guard.js";
import { registerExternalLinkChannel } from "@main/ipc/external-link.js";
import { loadAppSettings, registerSettingsChannel } from "@main/app-settings.js";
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
 * M8 에서 첫 실행 시 위치를 고르게 한다. 그 전까지 설치판은 문서 폴더를 쓴다.
 * 개발 모드는 코드 폴더 안 .dev-vault(git 이 추적하지 않는다). DEVNOTE_VAULT 로 다른 곳을 가리킬 수 있다.
 */
function defaultVaultRoot(): string {
  const override = process.env["DEVNOTE_VAULT"];
  if (override !== undefined) return override;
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
      preload: join(currentDirectory, "../preload/index.mjs"),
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

  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devServerUrl === undefined) {
    void window.loadFile(join(currentDirectory, "../renderer/index.html"));
  } else {
    void window.loadURL(devServerUrl);
  }

  return window;
}

/**
 * 지운 것은 Windows 휴지통으로 보낸다. E2E 는 DEVNOTE_TRASH 폴더로 옮겨 실제 휴지통을 채우지 않는다.
 */
async function trashItem(absolutePath: string): Promise<void> {
  const testTrash = process.env["DEVNOTE_TRASH"];
  if (testTrash === undefined) return shell.trashItem(absolutePath);
  await mkdir(testTrash, { recursive: true });
  await rename(absolutePath, join(testTrash, `${Date.now()}-${basename(absolutePath)}`));
}

void app.whenReady().then(async () => {
  vault = await openVault(defaultVaultRoot(), { trash: trashItem });
  disposeBridge = registerVaultBridge(vault, () => mainWindow);
  disposeAssets = serveAssets(vault.layout);
  registerCloseGuardChannel();
  registerExternalLinkChannel();
  await loadAppSettings();
  registerSettingsChannel();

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
