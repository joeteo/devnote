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

/** "다른 AI 도구" 의 [직접 하기]로 안내하는 도구. 공식 문서로 넣는 곳과 꼴을 확인한 것만 둔다(설계서 11.7절) */
export const OTHER_AI_TOOL_IDS = ["cursor", "vscode", "gemini-cli", "lm-studio"] as const;

export type OtherAiToolId = (typeof OTHER_AI_TOOL_IDS)[number];

export const OTHER_AI_TOOLS: readonly { readonly id: OtherAiToolId; readonly name: string }[] = [
  { id: "cursor", name: "Cursor" },
  { id: "vscode", name: "VS Code (Copilot)" },
  { id: "gemini-cli", name: "Gemini CLI" },
  { id: "lm-studio", name: "LM Studio" },
];

export function isOtherAiToolId(value: unknown): value is OtherAiToolId {
  return OTHER_AI_TOOL_IDS.includes(value as OtherAiToolId);
}

/** AI 도구에 등록하는 DevNote MCP 서버 이름 */
export const MCP_SERVER_NAME = "devnote";

export function isAiToolId(value: unknown): value is AiToolId {
  return AI_TOOL_IDS.includes(value as AiToolId);
}
