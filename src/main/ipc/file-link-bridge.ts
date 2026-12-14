import { appendFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { dialog, ipcMain, shell, type BrowserWindow } from "electron";
import { FILE_CHANNEL, type FileLinkState, type FileOpenOutcome } from "@shared/ipc/contract.js";
import { absoluteFileOf, isUncPath, isValidFileLink } from "@shared/vault-model/index.js";
import { ipcText } from "./messages/index.js";

/**
 * 파일 링크를 여는 쪽(설계서 9절 "파일 링크"). 바로 여는 것은 허용 목록의 종류와 폴더뿐이다.
 * 막는 목록은 .scr·.hta·.cpl·.jar 같은 것을 빠뜨리기 쉬워 허용 목록으로 둔다.
 */
const DIRECT_OPEN_EXTENSIONS = new Set([
  "pdf", "txt", "md", "log", "csv", "json", "xml", "yaml", "yml",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "hwp", "hwpx", "odt", "ods", "odp",
  "png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff",
  "zip", "7z", "rar", "tar", "gz", "tgz",
  "c", "h", "cc", "hh", "cpp", "hpp", "cxx", "hxx", "s", "asm", "ld", "map", "dts", "dtsi", "diff", "patch",
]);

/** 한 번에 보는 링크 수. 노트 하나에 이보다 많을 일은 없다 */
const MAX_INSPECTED = 500;

export function isDirectlyOpenable(path: string): boolean {
  return DIRECT_OPEN_EXTENSIONS.has(extname(path).slice(1).toLowerCase());
}

async function stateOf(path: string): Promise<FileLinkState> {
  try {
    return (await stat(path)).isDirectory() ? "folder" : "file";
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unchecked";
  }
}

/** 시험은 실제 프로그램을 띄우지 않고 연 경로를 이 파일에 적는다 */
async function openedForTest(kind: "open" | "reveal", path: string): Promise<boolean> {
  const log = process.env["DEVNOTE_FILE_OPEN_LOG"];
  if (log === undefined) return false;
  await appendFile(log, `${kind} ${path}\n`, "utf8");
  return true;
}

export function registerFileLinkChannel(vaultRoot: string, windowOf: () => BrowserWindow | null): () => void {
  const pathOf = (dataFile: unknown): string => {
    if (typeof dataFile !== "string" || !isValidFileLink(dataFile)) throw new Error(ipcText().notFileLink);
    return absoluteFileOf(dataFile, vaultRoot);
  };

  // 공유 드라이브는 보지 않는다. 접속하면 Windows 가 그 서버에 로그인 해시(NTLM)를 보낸다
  ipcMain.handle(FILE_CHANNEL.inspect, async (_event, dataFiles: unknown): Promise<Record<string, FileLinkState>> => {
    if (!Array.isArray(dataFiles)) throw new Error(ipcText().notFileLink);
    const wanted = dataFiles.filter((value): value is string => typeof value === "string" && isValidFileLink(value)).slice(0, MAX_INSPECTED);
    const states = await Promise.all(wanted.map(async (dataFile) => {
      const path = absoluteFileOf(dataFile, vaultRoot);
      return [dataFile, isUncPath(path) ? "unchecked" : await stateOf(path)] as const;
    }));
    return Object.fromEntries(states);
  });

  ipcMain.handle(FILE_CHANNEL.open, async (_event, dataFile: unknown, confirmed: unknown): Promise<FileOpenOutcome> => {
    const path = pathOf(dataFile);
    const state = await stateOf(path);
    if (state === "missing") return "missing";
    // macOS 앱(.app)은 폴더지만 열면 프로그램이 돈다
    const direct = state === "folder" ? extname(path).toLowerCase() !== ".app" : isDirectlyOpenable(path);
    if (!direct && confirmed !== true) return "confirm";
    if (await openedForTest("open", path)) return "opened";
    const failure = await shell.openPath(path);
    if (failure !== "") throw new Error(failure);
    return "opened";
  });

  ipcMain.handle(FILE_CHANNEL.reveal, async (_event, dataFile: unknown): Promise<boolean> => {
    const path = pathOf(dataFile);
    if ((await stateOf(path)) === "missing") return false;
    if (!(await openedForTest("reveal", path))) shell.showItemInFolder(path);
    return true;
  });

  ipcMain.handle(FILE_CHANNEL.pick, async (): Promise<string | null> => {
    const testPick = process.env["DEVNOTE_PICK_FILE"];
    if (testPick !== undefined) return testPick;
    const window = windowOf();
    const options = { properties: ["openFile" as const] };
    const picked = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });

  return () => {
    for (const channel of Object.values(FILE_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
