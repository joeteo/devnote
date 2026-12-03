import { mkdtempSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, nativeImage } from "electron";
import { appJobResultFile, type AppJob, type AppJobResult } from "@shared/app-job.js";
import { trashItem } from "@main/system-trash.js";
import { runExportJob } from "./export-job.js";

/**
 * 창 없이 일 하나만 하고 끝난다(설계서 11.6절). MCP 서버가 Electron 이 필요한 일을 맡길 때 쓴다.
 * 사용자의 앱 프로필(설정·창 상태)을 건드리지 않게 빈 임시 프로필로 띄운다.
 */

async function perform(job: AppJob): Promise<unknown> {
  switch (job.kind) {
    case "trash":
      for (const path of job.paths) await trashItem(path);
      return null;
    case "convertImage": {
      const image = nativeImage.createFromPath(job.source);
      if (image.isEmpty()) throw new Error("이미지를 읽지 못했습니다. PNG·JPEG 파일인지 확인해 주세요.");
      await writeFile(job.target, image.toPNG());
      return null;
    }
    case "export":
      return runExportJob(job.vault, job.request);
  }
}

export function runAppJob(jobFile: string): void {
  const profile = mkdtempSync(join(tmpdir(), "devnote-job-profile-"));
  app.setPath("userData", profile);
  app.disableHardwareAcceleration();
  // 숨은 창을 닫아도 앱이 먼저 끝나지 않게 한다. 끝은 아래에서 직접 낸다
  app.on("window-all-closed", () => undefined);

  void app.whenReady().then(async () => {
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
