import { appLaunchOf, createAppJobs } from "./app-jobs.js";
import { serveStdio, type ToolSpec } from "./protocol.js";
import { INSTRUCTIONS } from "./style-guide.js";
import type { ToolContext } from "./tool-context.js";
import { appTools } from "./tools/app-tools.js";
import { historyTools } from "./tools/history-tools.js";
import { imageTools } from "./tools/image-tools.js";
import { mediaTools } from "./tools/media-tools.js";
import { readTools } from "./tools/read-tools.js";
import { writeTools } from "./tools/write-tools.js";
import { VaultAccess } from "./vault-access.js";

/**
 * DevNote MCP 서버 진입점(설계서 11절). 앱 실행 파일을 ELECTRON_RUN_AS_NODE=1 로 띄워 Node 로 돈다.
 *   DevNote.exe <이 파일> --user-data <앱 사용자 데이터 폴더> [--vault <Vault 폴더>]
 * 표준 출력은 MCP 메시지 전용이다. 다른 출력은 모두 표준 오류로 보낸다.
 */

const VERSION = "0.0.1";

function optionOf(argv: readonly string[], name: string): string | null {
  const at = argv.indexOf(name);
  const value = at < 0 ? undefined : argv[at + 1];
  return value === undefined || value === "" ? null : value;
}

for (const method of ["log", "info", "warn", "debug"] as const) {
  console[method] = (...values: unknown[]) => console.error(...values);
}

const argv = process.argv.slice(2);
const userData = optionOf(argv, "--user-data");
const jobs = createAppJobs(appLaunchOf(process.argv[1] ?? ""), userData);
const vault = new VaultAccess({ pinnedVault: optionOf(argv, "--vault"), userData });
const context: ToolContext = { vault, jobs };
const tools: readonly ToolSpec[] = [...readTools(context), ...writeTools(context), ...imageTools(context), ...historyTools(context), ...mediaTools(context), ...appTools(context)];

await serveStdio({ name: "devnote", version: VERSION, instructions: INSTRUCTIONS }, tools, process.stdin, process.stdout);
await vault.close();
process.exit(0);
