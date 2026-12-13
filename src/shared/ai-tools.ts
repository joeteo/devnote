/** [연결] 한 번으로 등록하는 AI 도구(설계서 11.7절). 화면은 이 순서로 줄을 그린다 */
export const AI_TOOL_IDS = ["claude-code", "claude-desktop", "codex"] as const;

export type AiToolId = (typeof AI_TOOL_IDS)[number];

/** terminal: 터미널에서 쓰는 도구, desktop: 데스크톱 앱. 줄 아이콘을 정한다 */
export type AiToolKind = "terminal" | "desktop";

export interface AiTool {
  readonly id: AiToolId;
  readonly name: string;
  readonly kind: AiToolKind;
  /** 설치되지 않았을 때 [설치 안내]가 여는 주소 */
  readonly setupUrl: string;
}

export const AI_TOOLS: readonly AiTool[] = [
  { id: "claude-code", name: "Claude Code", kind: "terminal", setupUrl: "https://code.claude.com/docs/en/setup" },
  { id: "claude-desktop", name: "Claude Desktop", kind: "desktop", setupUrl: "https://claude.com/download" },
  { id: "codex", name: "Codex", kind: "terminal", setupUrl: "https://openai.com/codex" },
];

/** AI 도구에 등록하는 DevNote MCP 서버 이름 */
export const MCP_SERVER_NAME = "devnote";

export function isAiToolId(value: unknown): value is AiToolId {
  return AI_TOOL_IDS.includes(value as AiToolId);
}
