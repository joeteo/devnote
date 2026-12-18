import { existsSync } from "node:fs";
import { join } from "node:path";
import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { serveAssets } from "@main/ipc/asset-protocol.js";
import { registerVaultBridge } from "@main/ipc/vault-bridge.js";
import { registerSearchBridge } from "@main/ipc/search-bridge.js";
import { registerExportBridge } from "@main/ipc/export-bridge.js";
import { registerFileLinkChannel } from "@main/ipc/file-link-bridge.js";
import { ExportService } from "@main/export/export-service.js";
import { startSearchService, type SearchService } from "@main/search/search-service.js";
import { openVault, VAULT_CONFIG_FILE, VaultTooNewError, vaultFormatOf, type TrashItem, type VaultSession } from "@main/vault/index.js";
import { updateAppSettings } from "@main/app-settings.js";
import { addSampleNotes } from "@main/sample-vault.js";
import { registerVaultOpenedChannel } from "@main/ipc/vault-opened.js";
import { appText } from "@main/messages/index.js";

/** E2E 가 바깥 변경 알림을 늦출 때(DEVNOTE_WATCH_DELAY_MS). 알림이 자동 저장보다 늦어도 바깥 변경을 덮지 않는지 본다 */
function testWatchDelay(): { readonly watchDelayMs?: number } {
  const delay = Number(process.env["DEVNOTE_WATCH_DELAY_MS"]);
  return Number.isFinite(delay) && delay > 0 ? { watchDelayMs: delay } : {};
}

/**
 * 지금 연 Vault 하나를 맡는다. 열기·닫기와, 다른 폴더로 바꿔 열기.
 * 바꿔 열면 IPC·이미지 주소를 새 Vault 로 다시 잇고 창을 새로 읽는다.
 */
export class VaultHost {
  private session: VaultSession | null = null;
  private search: SearchService | null = null;
  private dispose: (() => void)[] = [];
  /** 마지막으로 시작한 열기. 닫으면 null. 실패한 열기도 남겨 화면이 그 오류를 받는다 */
  private opening: Promise<void> | null = null;

  constructor(
    private readonly trash: TrashItem,
    private readonly windowOf: () => BrowserWindow | null,
  ) {}

  get current(): VaultSession | null {
    return this.session;
  }

  /** 열었거나 여는 중인 Vault 가 있는가 */
  get hasVault(): boolean {
    return this.opening !== null;
  }

  /** 열기를 시작한다. 실패는 돌려준 promise 와 화면(vault-opened 채널)이 받는다 */
  open(root: string): Promise<void> {
    const opening = this.openSession(root);
    opening.catch(() => undefined);
    this.opening = opening;
    return opening;
  }

  private async openSession(root: string): Promise<void> {
    const session = await openVault(root, { trash: this.trash, housekeeping: true, ...testWatchDelay() });
    // 색인은 기다리지 않는다. 처음 맞추는 동안에도 앱은 열리고, 검색은 지금 색인으로 답한다
    const search = startSearchService(session.layout);
    this.session = session;
    this.search = search;
    this.dispose = [
      registerVaultBridge(session, this.windowOf),
      registerSearchBridge(search, this.windowOf),
      registerExportBridge(new ExportService(session, this.windowOf)),
      registerFileLinkChannel(session.layout.root, this.windowOf),
      session.onChange((paths) => search.notifyChanged(paths)),
    ];
  }

  /** 대기 중인 기록을 흘려보내고 워처를 닫는다. */
  async close(): Promise<void> {
    const opening = this.opening;
    this.opening = null;
    await opening?.catch(() => undefined);
    const closing = this.session;
    const search = this.search;
    this.session = null;
    this.search = null;
    for (const dispose of this.dispose) dispose();
    this.dispose = [];
    await search?.close();
    await closing?.close();
  }

  /** Vault 에 딸린 앱 채널(열기 기다리기·그림 주소·설정 창 "일반" 의 Vault 위치). 창을 만들기 전에 부른다 */
  registerChannels(): () => void {
    const disposeOpened = registerVaultOpenedChannel(() => this.opening ?? Promise.resolve());
    const disposeAssets = serveAssets(() => this.session?.layout ?? null);
    ipcMain.handle(APP_CHANNEL.revealVault, async () => {
      await this.opening?.catch(() => undefined);
      if (this.session !== null) await shell.openPath(this.session.layout.root);
    });
    ipcMain.handle(APP_CHANNEL.pickVaultFolder, async (event): Promise<string | null> => {
      // 고르기 창은 누른 창(설정 창) 위에 띄운다
      const window = BrowserWindow.fromWebContents(event.sender) ?? this.windowOf();
      const text = appText();
      const options = { title: text.chooseVaultFolderTitle, properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[] };
      const picked = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
      const folder = picked.canceled ? undefined : picked.filePaths[0];
      if (folder === undefined) return null;
      // DevNote Vault 가 아닌 폴더면 그 안에 새로 만든다는 것을 알린다
      if (!existsSync(join(folder, VAULT_CONFIG_FILE))) {
        const message = { type: "question" as const, buttons: [text.createVaultButton, text.cancelButton], defaultId: 0, cancelId: 1, message: text.createVaultConfirm, detail: folder };
        const answer = window === null ? await dialog.showMessageBox(message) : await dialog.showMessageBox(window, message);
        if (answer.response !== 0) return null;
      }
      return folder;
    });
    ipcMain.handle(APP_CHANNEL.switchVault, async (_event, folder: unknown) => {
      if (typeof folder !== "string" || folder.trim() === "") throw new Error(appText().notAFolder);
      // 열 수 없는 Vault 면 지금 Vault 를 닫기 전에 멈춘다
      if (vaultFormatOf(folder) === "too-new") throw new VaultTooNewError(folder);
      const created = !existsSync(join(folder, VAULT_CONFIG_FILE));
      await this.close();
      // 사용자가 고른 곳에 새로 만드는 Vault 에만 샘플을 넣는다. 열면서 색인·트리가 샘플을 읽는다
      if (created) await addSampleNotes(folder);
      await this.open(folder);
      await updateAppSettings({ vaultPath: folder });
      this.windowOf()?.webContents.reload();
    });
    return () => {
      disposeOpened();
      disposeAssets();
      for (const channel of [APP_CHANNEL.revealVault, APP_CHANNEL.pickVaultFolder, APP_CHANNEL.switchVault]) ipcMain.removeHandler(channel);
    };
  }
}
