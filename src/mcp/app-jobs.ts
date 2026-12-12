import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { APP_JOB_FLAG, appJobResultFile, pictureOutputFile, type AppJob, type AppJobResult, type ExportJobReport, type ExportJobRequest, type MarksJobOutcome } from "@shared/app-job.js";
import type { Scene, ScenePicture } from "@shared/scene/index.js";
import type { MarkEdits } from "@shared/scene/marks.js";
import { OPEN_NOTE_FLAG } from "@shared/open-note.js";
import { ToolError } from "./protocol.js";

/**
 * Electron 이 있어야 하는 일(내보내기·이미지 변환)을 앱 실행 파일에 맡긴다(설계서 11.6절).
 * 같은 실행 파일을 ELECTRON_RUN_AS_NODE 없이 다시 띄우면 앱(메인 프로세스)으로 뜨고, 일만 하고 끝난다.
 */

export interface AppJobs {
  /** PNG 가 아닌 이미지(JPEG 등)를 PNG 로 바꾼다 */
  convertImage(source: string): Promise<Uint8Array>;
  exportNotes(vault: string, request: ExportJobRequest): Promise<ExportJobReport>;
  /** 그림마다 표시 고치기를 장면에 입히고 합성 그림을 그린다(앱의 이미지 편집 엔진). 원본은 PNG 파일 경로 */
  drawMarks(bodyFont: string | null, images: readonly MarksDrawing[]): Promise<DrawnMarks[]>;
  /** 앱에서 노트를 연다. 떠 있는 앱에 넘기거나 앱을 켠다. 기다리지 않는다 */
  openNote(noteId: string): Promise<void>;
}

export interface MarksDrawing {
  readonly original: string;
  readonly scene: Scene;
  readonly edits: MarkEdits;
  /** 그림을 보이는 노트의 본문 폭(noteWidthOf) */
  readonly noteWidth: number;
}

export interface DrawnMarks extends Omit<MarksJobOutcome, "pictures"> {
  readonly png: Uint8Array;
  /** 새로 만든 그림(넣은 그림·배경을 지운 그림). 장면과 함께 저장한다 */
  readonly pictures: readonly ScenePicture[];
}

export interface AppLaunch {
  readonly command: string;
  /** 개발 실행이면 앱 폴더(electron.exe 에 넘긴다). 설치본이면 null */
  readonly appRoot: string | null;
}

/** MCP 스크립트(out/main/mcp.js) 위치에서 앱을 띄우는 방법을 정한다. 설치본은 스크립트가 app.asar 안에 있다 */
export function appLaunchOf(scriptPath: string): AppLaunch {
  const appRoot = resolve(dirname(scriptPath), "..", "..");
  return { command: process.execPath, appRoot: appRoot.toLowerCase().endsWith(".asar") ? null : appRoot };
}

const TIMEOUT_MS = { convertImage: 30_000, export: 180_000, drawMarks: 120_000 } as const;

async function runJob(launch: AppLaunch, job: AppJob): Promise<unknown> {
  const folder = await mkdtemp(join(tmpdir(), "devnote-job-"));
  const jobFile = join(folder, "job.json");
  try {
    await writeFile(jobFile, JSON.stringify(job), "utf8");
    const env = appEnvironment(null);
    const args = [...(launch.appRoot === null ? [] : [launch.appRoot]), APP_JOB_FLAG, jobFile];
    const child = spawn(launch.command, args, { env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let errors = "";
    child.stderr.on("data", (chunk: Buffer) => {
      errors = (errors + chunk.toString("utf8")).slice(-2000);
    });
    const exitCode = await new Promise<number | null>((done, fail) => {
      const timer = setTimeout(() => {
        child.kill();
        fail(new ToolError("DevNote didn't finish in time. Try again in a moment."));
      }, TIMEOUT_MS[job.kind]);
      child.on("error", (cause) => {
        clearTimeout(timer);
        fail(new ToolError(`Couldn't start DevNote: ${cause.message}`));
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        done(code);
      });
    });
    let result: AppJobResult;
    try {
      result = JSON.parse(await readFile(appJobResultFile(jobFile), "utf8")) as AppJobResult;
    } catch {
      throw new ToolError(`DevNote exited without a result (exit code ${String(exitCode)}). ${errors.trim()}`.trim());
    }
    if (!result.ok) throw new ToolError(result.error);
    return result.value;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** 앱으로 띄울 환경. userData 를 맞춰야 떠 있는 앱과 같은 단일 실행 잠금을 본다 */
function appEnvironment(userData: string | null): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env["ELECTRON_RUN_AS_NODE"];
  if (userData !== null) env["DEVNOTE_USER_DATA"] = userData;
  return env;
}

async function launchApp(launch: AppLaunch, userData: string | null, args: readonly string[]): Promise<void> {
  const child = spawn(launch.command, [...(launch.appRoot === null ? [] : [launch.appRoot]), ...args], { env: appEnvironment(userData), stdio: "ignore", detached: true });
  await new Promise<void>((done, fail) => {
    child.once("spawn", () => done());
    child.once("error", (cause) => fail(new ToolError(`Couldn't start DevNote: ${cause.message}`)));
  });
  child.unref();
}

export function createAppJobs(launch: AppLaunch, userData: string | null = null): AppJobs {
  return {
    convertImage: async (source) => {
      const folder = await mkdtemp(join(tmpdir(), "devnote-image-"));
      try {
        const target = join(folder, "image.png");
        await runJob(launch, { kind: "convertImage", source, target });
        return await readFile(target);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    exportNotes: async (vault, request) => (await runJob(launch, { kind: "export", vault, request })) as ExportJobReport,
    drawMarks: async (bodyFont, images) => {
      const folder = await mkdtemp(join(tmpdir(), "devnote-marks-"));
      try {
        const targets = images.map((image, index) => ({ ...image, composite: join(folder, `composite-${index}.png`) }));
        const outcomes = (await runJob(launch, { kind: "drawMarks", request: { bodyFont, images: targets } })) as MarksJobOutcome[];
        return await Promise.all(
          outcomes.map(async (outcome, index) => {
            const composite = targets[index]?.composite ?? "";
            const pictures = await Promise.all(outcome.pictures.map(async (id) => ({ id, png: await readFile(pictureOutputFile(composite, id)) })));
            return { ...outcome, png: await readFile(composite), pictures };
          }),
        );
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    openNote: (noteId) => launchApp(launch, userData, [OPEN_NOTE_FLAG, noteId]),
  };
}
