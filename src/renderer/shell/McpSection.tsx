import { AI_TOOLS } from "@shared/ai-tools.js";
import { sitePageUrl } from "@shared/app-links.js";
import { activeLocale } from "@shared/i18n/index.js";
import { AiToolRow, OtherAiToolsRow } from "./AiToolRow.js";
import { shellText } from "./messages/index.js";

/** 설정 "MCP": [연결]로 등록하는 도구마다 한 줄, 그 밖의 도구는 연결 설정 복사(설계서 11.7절) */
export function McpSection() {
  const text = shellText();
  return (
    <>
      <p className="settings-intro">{text.mcpIntro}</p>
      {AI_TOOLS.map((tool) => (
        <AiToolRow key={tool.id} tool={tool} />
      ))}
      <OtherAiToolsRow guideUrl={sitePageUrl(activeLocale(), "/features/mcp-connect#other-tools")} />
      <p className="settings-note">
        {text.mcpPrivacy} {text.mcpNote}
      </p>
    </>
  );
}
