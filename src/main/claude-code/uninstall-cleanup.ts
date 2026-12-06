import { MCP_SERVER_NAME, findClaudeCli, runClaude } from "./claude-cli.js";
import { setAutoApproved } from "./claude-code-permissions.js";

/**
 * DevNote 를 지울 때 Claude Code 에 남은 것을 지운다(설계서 11.7절): MCP 등록과 "묻지 않기" 허용 규칙.
 * Windows 제거 프로그램이 지우기 전에 앱 실행 파일을 Node 모드(ELECTRON_RUN_AS_NODE)로 띄워 부른다. 업데이트 때는 부르지 않는다.
 * Claude Code 가 없거나 연결하지 않았으면 할 일이 없을 뿐 실패로 끝내지 않는다(제거를 막지 않는다)
 */
async function cleanUp(): Promise<void> {
  const cli = findClaudeCli();
  if (cli !== null) await runClaude(cli, ["mcp", "remove", "--scope", "user", MCP_SERVER_NAME]);
  await setAutoApproved(MCP_SERVER_NAME, false).catch(() => undefined);
}

void cleanUp().finally(() => process.exit(0));
