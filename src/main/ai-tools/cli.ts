import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** AI 도구의 CLI(claude·codex)를 찾아 부른다. Electron 없이도 돈다(제거 프로그램이 Node 모드로 부르는 정리에서도 쓴다) */

export type CliName = "claude" | "codex";

const TIMEOUT_MS = 30_000;

/** 시험이 가짜 CLI 를 넘기는 환경 변수. 빈 값이면 없는 것으로 본다 */
const OVERRIDE_ENV: Readonly<Record<CliName, string>> = { claude: "DEVNOTE_CLAUDE_CLI", codex: "DEVNOTE_CODEX_CLI" };

/** CLI 실행 파일. 앱은 셸의 PATH 를 다 받지 못할 수 있어(macOS 에서 Finder 로 띄운 경우) 흔한 설치 위치도 본다 */
export function findCli(name: CliName): string | null {
  const override = process.env[OVERRIDE_ENV[name]];
  if (override !== undefined) return override === "" ? null : override;
  const names = process.platform === "win32" ? [`${name}.exe`, `${name}.cmd`] : [name];
  const folders = [
    ...(process.env["PATH"] ?? "").split(delimiter),
    join(homedir(), ".local", "bin"),
    ...(process.platform === "win32" ? [join(process.env["APPDATA"] ?? "", "npm")] : ["/usr/local/bin", "/opt/homebrew/bin", join(homedir(), ".npm-global", "bin")]),
  ].filter((folder) => folder !== "");
  for (const folder of folders) {
    for (const candidateName of names) {
      const candidate = join(folder, candidateName);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** 터미널에 붙여 넣을 명령 한 줄. 빈칸·따옴표가 든 인자는 따옴표로 감싼다 */
export function commandLine(parts: readonly string[]): string {
  return parts.map((part) => (/[\s"]/.test(part) ? `"${part}"` : part)).join(" ");
}

export interface CliResult {
  readonly code: number | null;
  readonly output: string;
}

export function runCli(cli: string, args: readonly string[]): Promise<CliResult> {
  // npm 으로 깐 .cmd 는 cmd.exe 로만 띄울 수 있다. 인자는 모두 따옴표로 감싼다(경로에 따옴표는 올 수 없다)
  const batch = /\.(cmd|bat)$/i.test(cli);
  const child = batch
    ? spawn("cmd.exe", ["/d", "/s", "/c", `"${[cli, ...args].map((part) => `"${part}"`).join(" ")}"`], { windowsVerbatimArguments: true, windowsHide: true })
    : spawn(cli, args, { windowsHide: true });
  return new Promise((resolve) => {
    let output = "";
    const collect = (chunk: Buffer): void => {
      output = (output + chunk.toString("utf8")).slice(-4000);
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.on("error", (cause) => {
      clearTimeout(timer);
      resolve({ code: null, output: cause.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}
