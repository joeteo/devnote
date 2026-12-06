import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * 진짜 claude 대신 앱이 부르는 가짜 Claude Code CLI 를 home 에 만들고, 앱에 넘길 환경 변수를 돌려준다.
 * get 은 등록 여부로 답하고 add·remove 는 등록 표시 파일을 만들고 지운다(tests/e2e/mcp.spec.ts 의 가짜와 같은 방식).
 * Claude Code 설정(CLAUDE_CONFIG_DIR)도 home 안에 두어 실제 사용자 설정을 건드리지 않는다
 */
export async function fakeClaudeEnvironment(home: string): Promise<Readonly<Record<string, string>>> {
  const windows = process.platform === "win32";
  const cli = join(home, windows ? "claude.cmd" : "claude");
  if (windows) {
    await writeFile(
      cli,
      [
        "@echo off",
        'if "%~2"=="get" (if exist "%~dp0registered" (exit /b 0) else (exit /b 1))',
        'if "%~2"=="add" (echo %* > "%~dp0registered" & exit /b 0)',
        'if "%~2"=="remove" (if exist "%~dp0registered" del "%~dp0registered" & exit /b 0)',
        "exit /b 0",
        "",
      ].join("\r\n"),
    );
  } else {
    await writeFile(
      cli,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        'case "$2" in',
        '  get) [ -f "$here/registered" ] && exit 0 || exit 1 ;;',
        '  add) echo "$*" > "$here/registered"; exit 0 ;;',
        '  remove) rm -f "$here/registered"; exit 0 ;;',
        "esac",
        "exit 0",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
  }
  return { DEVNOTE_CLAUDE_CLI: cli, CLAUDE_CONFIG_DIR: join(home, ".claude") };
}
