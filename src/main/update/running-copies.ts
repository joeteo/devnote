import { execFile } from "node:child_process";
import { basename, win32 } from "node:path";
import { promisify } from "node:util";

/** Win32_Process 에서 읽는 항목(PowerShell ConvertTo-Json 의 이름 그대로) */
export interface ProcessEntry {
  readonly ProcessId: number;
  readonly ParentProcessId: number;
  readonly ExecutablePath: string | null;
  readonly CommandLine: string | null;
}

export interface RunningCopies {
  /** 이 앱과 그 자식을 뺀, 같은 설치 폴더의 실행 파일로 떠 있는 프로세스 */
  readonly total: number;
  /** 그중 AI 도구가 띄운 MCP 서버 */
  readonly mcp: number;
}

export interface SelfProcess {
  readonly pid: number;
  readonly executable: string;
}

/** ConvertTo-Json 출력. 하나면 객체, 여럿이면 배열, 없으면 빈 출력이다 */
export function parseProcessList(json: string): ProcessEntry[] {
  const text = json.trim();
  if (text === "") return [];
  const parsed: unknown = JSON.parse(text);
  const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  return items.filter((item): item is ProcessEntry => typeof item === "object" && item !== null && typeof (item as ProcessEntry).ProcessId === "number");
}

/** 같은 설치 폴더의 실행 파일로 떠 있는 다른 프로세스. 자기와 자기 자식(렌더러·GPU·crashpad 도 이름이 같다)은 뺀다 */
export function countOtherCopies(entries: readonly ProcessEntry[], self: SelfProcess): RunningCopies {
  const folder = `${win32.dirname(self.executable)}${win32.sep}`.toLowerCase();
  const others = entries.filter(
    (entry) =>
      entry.ExecutablePath !== null &&
      entry.ExecutablePath.toLowerCase().startsWith(folder) &&
      entry.ProcessId !== self.pid &&
      entry.ParentProcessId !== self.pid,
  );
  return { total: others.length, mcp: others.filter((entry) => entry.CommandLine?.includes("mcp.js") === true).length };
}

/**
 * 이 설치 폴더의 DevNote 가 이 앱 말고 또 떠 있는지 센다(Windows. 설계서 13절 "설치·제거와 실행 중인 DevNote").
 * 셀 수 없으면 null — 설치를 막지 않는다(설치 프로그램이 다시 확인한다)
 */
export async function countRunningCopies(): Promise<RunningCopies | null> {
  const name = basename(process.execPath).replace(/'/g, "''");
  // 경로에 한글이 있어도 깨지지 않게 UTF-8 로 내보낸다
  const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name='${name}'" | Select-Object ProcessId, ParentProcessId, ExecutablePath, CommandLine | ConvertTo-Json -Compress`;
  try {
    const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, encoding: "utf8" });
    return countOtherCopies(parseProcessList(stdout), { pid: process.pid, executable: process.execPath });
  } catch {
    return null;
  }
}
