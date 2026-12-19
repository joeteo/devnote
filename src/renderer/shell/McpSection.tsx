import { AI_TOOLS } from "@shared/ai-tools.js";
import { AiToolRow, OtherAiToolsRow } from "./AiToolRow.js";
import { shellText } from "./messages/index.js";

/** 설정 "MCP": [연결]로 등록하는 도구마다 한 줄, 그 밖의 도구는 [직접 하기] 안내(설계서 11.7절). onShowHelp 는 사용법의 MCP 연결 페이지를 연다 */
export function McpSection({ onShowHelp }: { readonly onShowHelp: () => void }) {
  const text = shellText();
  return (
    <>
      <p className="settings-intro">
        {text.mcpIntro}{" "}
        <button type="button" className="settings-link" onClick={onShowHelp}>
          {text.learnMore}
        </button>
      </p>
      {AI_TOOLS.map((tool) => (
        <AiToolRow key={tool.id} tool={tool} />
      ))}
      <OtherAiToolsRow />
      <p className="settings-note">
        {text.mcpPrivacy} {text.mcpNote}
      </p>
    </>
  );
}
