import { execFile, spawn } from "node:child_process";
import { open, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { Notification, app } from "electron";
import { updateText } from "./messages/index.js";

/** 설치가 끝나기를 기다릴 가장 긴 시간(초). 넘으면 기다리지 않고 연다 */
const INSTALL_WAIT_SECONDS = 300;
/** 알림을 띄우고 앱을 끝내기 전 기다리는 시간. 알림이 뜨기 전에 끝나지 않게 */
const NOTICE_SHOW_MS = 1500;
/** Windows 알림의 앱 ID. electron-builder.yml 의 appId 와 같아야 시작 메뉴 바로가기와 짝이 맞는다 */
const APP_USER_MODEL_ID = "io.github.joeteo.devnote";

/** app-update.yml 에서 electron-updater 의 내려받기 폴더 이름 */
export function updaterCacheDirName(updateConfig: string): string | null {
  const value = /^updaterCacheDirName:\s*(.+)$/m.exec(updateConfig)?.[1]?.trim().replace(/^["']|["']$/g, "");
  return value === undefined || value === "" ? null : value;
}

/** tasklist /FO CSV /NH 출력의 첫 프로세스 ID. 없으면("정보: …" 한 줄) null */
export function firstProcessId(tasklistCsv: string): number | null {
  const match = /^"[^"]*","(\d+)"/m.exec(tasklistCsv);
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** 받아 둔 새 판의 설치 파일 경로. 받은 판이 없으면 null */
async function pendingInstaller(): Promise<string | null> {
  try {
    const dirName = updaterCacheDirName(await readFile(join(process.resourcesPath, "app-update.yml"), "utf8"));
    if (dirName === null) return null;
    const cacheBase = process.env["LOCALAPPDATA"] ?? join(app.getPath("home"), "AppData", "Local");
    const pending = join(cacheBase, dirName, "pending");
    const info = JSON.parse(await readFile(join(pending, "update-info.json"), "utf8")) as { fileName?: unknown };
    return typeof info.fileName === "string" && info.fileName !== "" ? join(pending, info.fileName) : null;
  } catch {
    return null;
  }
}

/** 실행 중인 exe 는 쓰기로 열 수 없다. 설치가 끝난 뒤에도 받은 파일이 남아 있어 켤 때마다 프로세스 목록을 읽지 않게 먼저 본다 */
async function isLocked(path: string): Promise<boolean> {
  try {
    const handle = await open(path, "r+");
    await handle.close();
    return false;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "EBUSY" || code === "EPERM";
  }
}

async function runningProcessId(imageName: string): Promise<number | null> {
  try {
    const { stdout } = await promisify(execFile)("tasklist", ["/FI", `IMAGENAME eq ${imageName}`, "/FO", "CSV", "/NH"], { windowsHide: true });
    return firstProcessId(stdout);
  } catch {
    return null;
  }
}

/**
 * 설치가 끝나면 이 앱을 다시 켜는 숨은 PowerShell 을 띄운다.
 * 콘솔 없이(detached) 띄운 PowerShell 은 아무것도 하지 않고 끝나고, 콘솔을 붙여 띄운 자식은 앱이 끝날 때 함께 끝난다.
 * 그래서 붙여 띄운 PowerShell 이 기다릴 PowerShell 을 따로 띄우고 끝난다(손자는 앱과 함께 끝나지 않는다).
 */
async function startWaiter(installerProcess: number): Promise<void> {
  const executable = process.execPath.replace(/'/g, "''");
  const waiter = `Wait-Process -Id ${installerProcess} -Timeout ${INSTALL_WAIT_SECONDS} -ErrorAction SilentlyContinue; Start-Process -FilePath '${executable}'`;
  const encoded = Buffer.from(waiter, "utf16le").toString("base64");
  const launcher = `Start-Process -FilePath powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'`;
  await new Promise<void>((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", launcher], { stdio: "ignore", windowsHide: true });
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });
}

/**
 * 끌 때 조용히 설치하는 사이에 다시 켜면(설계서 13절) 설치가 끝난 뒤 새 판을 열도록 맡기고 true 를 돌려준다. 부른 쪽은 창을 띄우지 않고 끝낸다.
 * 설치 프로그램이 파일을 바꾸기 전에 DevNote.exe 를 모두 끝내므로 기다리는 일은 앱 밖의 숨은 PowerShell 이 맡는다.
 */
export async function deferToRunningInstall(): Promise<boolean> {
  if (process.platform !== "win32" || !app.isPackaged) return false;
  // 설치 프로그램이 마지막에 띄운 앱이다. 파일은 다 바뀌었으니 기다리지 않고 연다
  if (process.argv.includes("--updated")) return false;
  const installer = await pendingInstaller();
  if (installer === null || !(await isLocked(installer))) return false;
  const installerProcess = await runningProcessId(basename(installer));
  if (installerProcess === null) return false;

  // 다시 켤 앱이 "하나만" 잠금에 막혀 곧바로 꺼지지 않게, 이 앱이 끝나기 전에 잠금을 놓는다
  app.releaseSingleInstanceLock();
  await startWaiter(installerProcess);

  if (Notification.isSupported()) {
    app.setAppUserModelId(APP_USER_MODEL_ID);
    const text = updateText();
    new Notification({ title: text.installingTitle, body: text.installingBody }).show();
    await new Promise((resolve) => setTimeout(resolve, NOTICE_SHOW_MS));
  }
  return true;
}
