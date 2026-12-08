import { mkdtempSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, nativeImage } from "electron";
import { appJobResultFile, type AppJob, type AppJobResult } from "@shared/app-job.js";
import { runExportJob } from "./export-job.js";
import { runMarksJob } from "./marks-job.js";
import { readSavedAppSettings } from "@main/app-settings.js";
import { applyLocale } from "@main/locale.js";
import { jobText } from "./messages/index.js";

/**
 * 창 없이 일 하나만 하고 끝난다(설계서 11.6절). MCP 서버가 Electron 이 필요한 일을 맡길 때 쓴다.
 * 사용자의 앱 프로필(설정·창 상태)을 건드리지 않게 빈 임시 프로필로 띄운다.
 * 결과물(내보낸 문서·오류)은 사용자의 화면 언어를 따르므로 언어만 원래 프로필의 설정에서 읽는다.
 */

async function perform(job: AppJob): Promise<unknown> {
  switch (job.kind) {
    case "convertImage": {
      const image = nativeImage.createFromPath(job.source);
      if (image.isEmpty()) throw new Error(jobText().imageUnreadable);
      await writeFile(job.target, image.toPNG());
      return null;
    }
    case "export":
      return runExportJob(job.vault, job.request);
    case "drawMarks":
      return runMarksJob(job.request);
  }
}

export function runAppJob(jobFile: string): void {
  // 시험은 DEVNOTE_USER_DATA 로 앱 프로필을 바꾼다(app.ts). 언어도 그 프로필에서 읽는다
  const userDataOverride = process.env["DEVNOTE_USER_DATA"];
  if (userDataOverride !== undefined) app.setPath("userData", userDataOverride);
  const saved = readSavedAppSettings();
  const profile = mkdtempSync(join(tmpdir(), "devnote-job-profile-"));
  app.setPath("userData", profile);
  app.disableHardwareAcceleration();
  // 숨은 창을 닫아도 앱이 먼저 끝나지 않게 한다. 끝은 아래에서 직접 낸다
  app.on("window-all-closed", () => undefined);

  void app.whenReady().then(async () => {
    applyLocale(saved.settings, saved.beforeLanguages);
    let result: AppJobResult;
    try {
      const job = JSON.parse(await readFile(jobFile, "utf8")) as AppJob;
      result = { ok: true, value: await perform(job) };
    } catch (cause) {
      result = { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
    }
    await writeFile(appJobResultFile(jobFile), JSON.stringify(result), "utf8");
    // 임시 프로필은 끝날 때 지운다(Chromium 이 쥔 파일이 남아 있으면 그냥 둔다)
    process.on("exit", () => {
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        // 다음 정리 때 OS 가 지운다
      }
    });
    app.exit(0);
  });
}
