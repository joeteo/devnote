import { existsSync } from "node:fs";
import { join } from "node:path";
import { app, dialog, ipcMain, type BrowserWindow } from "electron";
import { APP_CHANNEL, type PickedFolder, type StartupState, type VaultProblem } from "@shared/ipc/contract.js";
import { VAULT_CONFIG_FILE, vaultFormatOf } from "@main/vault/index.js";
import { appSettings } from "@main/app-settings.js";
import { appText } from "@main/messages/index.js";

/**
 * 앱을 띄울 때 열 Vault(설계서 13절). 시험용 DEVNOTE_VAULT > 설정의 지난번 Vault.
 * 정해진 것이 없거나 지난번 Vault 를 열 수 없으면 null — 첫 화면에서 사용자가 고른다.
 * 지난번 Vault 가 사라졌을 때 그 자리에 빈 Vault 를 새로 만들지 않는다(노트가 사라진 것처럼 보인다).
 */
export function vaultToOpen(): string | null {
  const override = process.env["DEVNOTE_VAULT"];
  if (override !== undefined) return override;
  const chosen = appSettings().vaultPath;
  return chosen !== null && problemOf(chosen) === null ? chosen : null;
}

/** 지난번 Vault 를 열 수 없는 까닭. 열 수 있으면 null */
function problemOf(folder: string): VaultProblem | null {
  if (!isVault(folder)) return { kind: "missing", path: folder };
  if (vaultFormatOf(folder) === "too-new") return { kind: "too-new", path: folder };
  return null;
}

function isVault(folder: string): boolean {
  return existsSync(join(folder, VAULT_CONFIG_FILE));
}

/** 새 Vault 의 기본 위치. 문서 폴더보다 짧고 OneDrive 로 옮겨진 문서 폴더를 피한다(설계서 8.1절). 개발 실행은 코드 폴더 안 */
function suggestedVaultPath(): string {
  return app.isPackaged ? join(app.getPath("home"), "DevNote") : join(app.getAppPath(), ".dev-vault");
}

/** 첫 화면이 묻는 것. hasVault: 지금 Vault 가 열려 있는가 */
export function registerStartupChannel(hasVault: () => boolean, windowOf: () => BrowserWindow | null): () => void {
  ipcMain.handle(APP_CHANNEL.startup, (): StartupState => {
    if (hasVault()) return { kind: "ready" };
    const suggested = suggestedVaultPath();
    const chosen = appSettings().vaultPath;
    return { kind: "choose", problem: chosen === null ? null : problemOf(chosen), suggested: { path: suggested, isVault: isVault(suggested) } };
  });
  ipcMain.handle(APP_CHANNEL.pickFolder, async (_event, defaultPath: unknown): Promise<PickedFolder | null> => {
    const window = windowOf();
    const options = {
      title: appText().newVaultLocationTitle,
      ...(typeof defaultPath === "string" ? { defaultPath } : {}),
      properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[],
    };
    const picked = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
    const folder = picked.canceled ? undefined : picked.filePaths[0];
    return folder === undefined ? null : { path: folder, isVault: isVault(folder) };
  });
  return () => {
    ipcMain.removeHandler(APP_CHANNEL.startup);
    ipcMain.removeHandler(APP_CHANNEL.pickFolder);
  };
}
