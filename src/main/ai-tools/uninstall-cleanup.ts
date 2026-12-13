import { AI_TOOL_IDS } from "@shared/ai-tools.js";
import { removeAllowRule } from "./claude-code.js";
import { aiToolLink } from "./tools.js";

/**
 * DevNote 를 지울 때 AI 도구에 남은 devnote 등록을 지운다(설계서 11.7절). Claude Code 는 지난 판의 "묻지 않기" 허용 규칙도.
 * Windows 제거 프로그램이 지우기 전에 앱 실행 파일을 Node 모드(ELECTRON_RUN_AS_NODE)로 띄워 부른다. 업데이트 때는 부르지 않는다.
 * 연결하지 않은 도구는 할 일이 없을 뿐이고, 실패해도 제거를 막지 않는다
 */
async function cleanUp(): Promise<void> {
  await Promise.allSettled([
    ...AI_TOOL_IDS.map(async (id) => {
      const link = aiToolLink(id);
      if (await link.installed()) await link.disconnect();
    }),
    removeAllowRule(),
  ]);
}

void cleanUp().finally(() => process.exit(0));
