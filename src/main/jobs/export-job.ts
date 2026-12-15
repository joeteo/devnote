import { BrowserWindow, ipcMain } from "electron";
import { JOB_CHANNEL } from "@shared/ipc/contract.js";
import type { AppJobResult, ExportJobReport, ExportJobRequest } from "@shared/app-job.js";
import { openVault, withoutAiHidden, type VaultSession } from "@main/vault/index.js";
import { ExportService } from "@main/export/export-service.js";
import { registerVaultBridge } from "@main/ipc/vault-bridge.js";
import { registerExportBridge } from "@main/ipc/export-bridge.js";
import { registerVaultOpenedChannel } from "@main/ipc/vault-opened.js";
import { PRELOAD_FILE, loadRenderer } from "@main/renderer-entry.js";
import { activeLocale } from "@shared/i18n/index.js";
import { registerLocaleChannel } from "@main/locale.js";
import { jobText } from "./messages/index.js";

/**
 * 창 없는 내보내기. 앱의 내보내기 창과 같은 화면 코드(범위 펼치기·다이어그램 그리기·마크다운 변환)를
 * 숨은 창에서 돌리고, main 의 ExportService 가 파일을 쓴다. 그래서 결과가 앱에서 내보낸 것과 같다.
 */

const TIMEOUT_MS = 170_000;

/** 트리에서 AI 에게 숨긴 것을 뺀 세션. 폴더를 펼치는 화면이 이 트리를 본다 */
function visibleToAi(session: VaultSession): VaultSession {
  return Object.create(session, { tree: { value: async () => withoutAiHidden(await session.tree()) } }) as VaultSession;
}

export async function runExportJob(vaultRoot: string, request: ExportJobRequest): Promise<ExportJobReport> {
  const opened = await openVault(vaultRoot, { watch: false });
  const session = visibleToAi(opened);
  const window = new BrowserWindow({
    show: false,
    webPreferences: { preload: PRELOAD_FILE, contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  const service = new ExportService(session, () => window);
  service.approve(request.path);
  // 숨은 창도 사용자의 화면 언어로 그린다(preload 가 언어를 묻는다)
  const dispose = [registerVaultBridge(session, () => window), registerVaultOpenedChannel(() => Promise.resolve()), registerExportBridge(service), registerLocaleChannel(activeLocale)];
  try {
    const result = await new Promise<AppJobResult>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(jobText().exportTimedOut)), TIMEOUT_MS);
      ipcMain.handle(JOB_CHANNEL.exportRequest, () => request);
      ipcMain.handle(JOB_CHANNEL.done, (_event, answer: AppJobResult) => {
        clearTimeout(timer);
        resolve(answer);
      });
      window.webContents.on("render-process-gone", (_event, details) => {
        clearTimeout(timer);
        reject(new Error(jobText().exportViewCrashed(details.reason)));
      });
      loadRenderer(window, { job: "export" }).catch((cause: unknown) => {
        clearTimeout(timer);
        reject(cause instanceof Error ? cause : new Error(String(cause)));
      });
    });
    if (!result.ok) throw new Error(result.error);
    return result.value as ExportJobReport;
  } finally {
    ipcMain.removeHandler(JOB_CHANNEL.exportRequest);
    ipcMain.removeHandler(JOB_CHANNEL.done);
    for (const stop of dispose) stop();
    window.destroy();
    await opened.close();
  }
}
