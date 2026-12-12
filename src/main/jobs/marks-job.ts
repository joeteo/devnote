import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BrowserWindow, ipcMain } from "electron";
import { JOB_CHANNEL } from "@shared/ipc/contract.js";
import { pictureOutputFile, type AppJobResult, type MarksJobOutcome, type MarksJobRequest, type MarksViewOutcome, type MarksViewRequest } from "@shared/app-job.js";
import { pictureFilesOf, type MarkEdits } from "@shared/scene/marks.js";
import { PRELOAD_FILE, loadRenderer } from "@main/renderer-entry.js";
import { activeLocale } from "@shared/i18n/index.js";
import { registerLocaleChannel } from "@main/locale.js";
import { jobText } from "./messages/index.js";
import { pictureFileName, pictureIdsOf, type Scene } from "@shared/scene/index.js";

/**
 * 창 없는 표시 그리기(설계서 11.4절). 앱 이미지 편집기와 같은 화면 코드(엔진·합성)를 숨은 창에서 돌려
 * AI 가 준 표시를 장면에 입히고 합성 그림을 쓴다. Vault 는 열지 않는다 — 장면 저장은 맡긴 쪽(MCP)이 한다.
 */

const TIMEOUT_MS = 110_000;

/** 장면이 쓰는 넣은 그림. 원본과 같은 이미지 폴더에 있다. 없는 그림은 건너뛴다 */
async function readPictures(original: string, scene: Scene): Promise<Record<string, Uint8Array>> {
  const ids = scene.version === 2 ? pictureIdsOf(scene.elements) : [];
  const read = await Promise.all(ids.map(async (id) => [id, await readFile(join(dirname(original), pictureFileName(id))).catch(() => null)] as const));
  return Object.fromEntries(read.filter((entry): entry is readonly [string, Buffer] => entry[1] !== null));
}

/** 표시가 넣을 그림 파일(AI 가 준 경로) */
async function readSources(edits: MarkEdits): Promise<Record<string, Uint8Array>> {
  const files = pictureFilesOf(edits);
  const read = await Promise.all(
    files.map(async (path) => {
      try {
        return [path, await readFile(path)] as const;
      } catch {
        throw new Error(jobText().pictureUnreadable(path));
      }
    }),
  );
  return Object.fromEntries(read);
}

export async function runMarksJob(request: MarksJobRequest): Promise<MarksJobOutcome[]> {
  const view: MarksViewRequest = {
    bodyFont: request.bodyFont,
    images: await Promise.all(request.images.map(async (image) => ({ original: await readFile(image.original), pictures: await readPictures(image.original, image.scene), sources: await readSources(image.edits), scene: image.scene, edits: image.edits, noteWidth: image.noteWidth }))),
  };
  const window = new BrowserWindow({
    show: false,
    webPreferences: { preload: PRELOAD_FILE, contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  const disposeLocale = registerLocaleChannel(activeLocale);
  try {
    const result = await new Promise<AppJobResult>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(jobText().marksTimedOut)), TIMEOUT_MS);
      ipcMain.handle(JOB_CHANNEL.marksRequest, () => view);
      ipcMain.handle(JOB_CHANNEL.done, (_event, answer: AppJobResult) => {
        clearTimeout(timer);
        resolve(answer);
      });
      window.webContents.on("render-process-gone", (_event, details) => {
        clearTimeout(timer);
        reject(new Error(jobText().marksViewCrashed(details.reason)));
      });
      loadRenderer(window, { job: "marks" }).catch((cause: unknown) => {
        clearTimeout(timer);
        reject(cause instanceof Error ? cause : new Error(String(cause)));
      });
    });
    if (!result.ok) throw new Error(result.error);
    const outcomes = result.value as MarksViewOutcome[];
    return await Promise.all(
      outcomes.map(async (outcome, index) => {
        const target = request.images[index];
        if (target === undefined) throw new Error(jobText().marksViewCrashed("result count"));
        await writeFile(target.composite, outcome.png);
        const pictures = Object.entries(outcome.pictures);
        await Promise.all(pictures.map(([id, png]) => writeFile(pictureOutputFile(target.composite, id), png)));
        return { scene: outcome.scene, width: outcome.width, height: outcome.height, warnings: outcome.warnings, pictures: pictures.map(([id]) => id) };
      }),
    );
  } finally {
    ipcMain.removeHandler(JOB_CHANNEL.marksRequest);
    ipcMain.removeHandler(JOB_CHANNEL.done);
    disposeLocale();
    window.destroy();
  }
}
