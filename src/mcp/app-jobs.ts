import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { APP_JOB_FLAG, appJobResultFile, type AppJob, type AppJobResult, type ExportJobReport, type ExportJobRequest } from "@shared/app-job.js";
import { ToolError } from "./protocol.js";

/**
 * Electron 이 있어야 하는 일(내보내기·휴지통·이미지 변환)을 앱 실행 파일에 맡긴다(설계서 11.6절).
 * 같은 실행 파일을 ELECTRON_RUN_AS_NODE 없이 다시 띄우면 앱(메인 프로세스)으로 뜨고, 일만 하고 끝난다.
 */

export interface AppJobs {
  trash(path: string): Promise<void>;
  /** PNG 가 아닌 이미지(JPEG 등)를 PNG 로 바꾼다 */
  convertImage(source: string): Promise<Uint8Array>;
  exportNotes(vault: string, request: ExportJobRequest): Promise<ExportJobReport>;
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

const TIMEOUT_MS = { trash: 30_000, convertImage: 30_000, export: 180_000 } as const;

async function runJob(launch: AppLaunch, job: AppJob): Promise<unknown> {
  const folder = await mkdtemp(join(tmpdir(), "devnote-job-"));
  const jobFile = join(folder, "job.json");
  try {
    await writeFile(jobFile, JSON.stringify(job), "utf8");
    const env = { ...process.env };
    delete env["ELECTRON_RUN_AS_NODE"];
    const args = [...(launch.appRoot === null ? [] : [launch.appRoot]), APP_JOB_FLAG, jobFile];
    const child = spawn(launch.command, args, { env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let errors = "";
    child.stderr.on("data", (chunk: Buffer) => {
      errors = (errors + chunk.toString("utf8")).slice(-2000);
    });
    const exitCode = await new Promise<number | null>((done, fail) => {
      const timer = setTimeout(() => {
        child.kill();
        fail(new ToolError("DevNote 가 제시간에 끝내지 못했습니다. 잠시 뒤 다시 시도해 주세요."));
      }, TIMEOUT_MS[job.kind]);
      child.on("error", (cause) => {
        clearTimeout(timer);
        fail(new ToolError(`DevNote 를 띄우지 못했습니다: ${cause.message}`));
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
      throw new ToolError(`DevNote 가 결과를 남기지 않고 끝났습니다(종료 코드 ${String(exitCode)}). ${errors.trim()}`.trim());
    }
    if (!result.ok) throw new ToolError(result.error);
    return result.value;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export function createAppJobs(launch: AppLaunch): AppJobs {
  return {
    trash: async (path) => {
      await runJob(launch, { kind: "trash", paths: [path] });
    },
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
  };
}
