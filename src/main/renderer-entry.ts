import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserWindow } from "electron";

/** 화면(renderer)을 띄우는 곳. 앱 창과 창 없는 일(내보내기)이 같이 쓴다. */

const currentDirectory = dirname(fileURLToPath(import.meta.url));

export const PRELOAD_FILE = join(currentDirectory, "../preload/index.mjs");

/** 개발 서버가 떠 있으면 그 주소, 아니면 빌드한 파일. query 는 화면이 할 일(예: job=export) */
export function loadRenderer(window: BrowserWindow, query: Readonly<Record<string, string>> = {}): Promise<void> {
  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devServerUrl === undefined) return window.loadFile(join(currentDirectory, "../renderer/index.html"), { query: { ...query } });
  const url = new URL(devServerUrl);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return window.loadURL(url.toString());
}
