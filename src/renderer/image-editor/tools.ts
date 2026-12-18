/** 이미지 편집 도구(설계서 5.2). 단축키는 한 글자다. 이름·쓰는 법은 imageEditorText 의 toolName·toolHint */
export type ToolId = "select" | "rect" | "ellipse" | "diamond" | "arrow" | "line" | "pen" | "highlight" | "text" | "counter" | "mosaic" | "blur" | "spotlight" | "crop";

export interface ToolInfo {
  readonly id: ToolId;
  readonly key: string;
}

/** 그림 넣기 단축키. 도구가 아니라 파일 고르기를 연다 */
export const PICTURE_KEY = "I";

/** 막대 순서. null 은 구분선 자리, "picture" 는 그림 넣기 단추 */
export const TOOL_RAIL: readonly (ToolInfo | "picture" | null)[] = [
  { id: "select", key: "V" },
  null,
  { id: "rect", key: "R" },
  { id: "ellipse", key: "O" },
  { id: "diamond", key: "D" },
  { id: "arrow", key: "A" },
  { id: "line", key: "L" },
  { id: "pen", key: "P" },
  { id: "highlight", key: "H" },
  { id: "text", key: "T" },
  { id: "counter", key: "N" },
  "picture",
  null,
  { id: "mosaic", key: "M" },
  { id: "blur", key: "B" },
  { id: "spotlight", key: "S" },
  null,
  { id: "crop", key: "C" },
];

/** 그린 뒤 그린 것을 고른 채 두는 도구(그림판처럼). 펜·형광펜은 이어 긋고, 텍스트는 바로 글쓰기로 들어간다 */
export const SELECTS_DRAWN: ReadonlySet<ToolId> = new Set<ToolId>(["rect", "ellipse", "diamond", "arrow", "line", "counter", "mosaic", "blur", "spotlight"]);

/** 캡처 사진에만 두는 도구(캔버스에는 비출 사진이 없다) */
export const PHOTO_ONLY_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(["spotlight"]);

export const TOOLS: readonly ToolInfo[] = TOOL_RAIL.filter((tool): tool is ToolInfo => tool !== null && tool !== "picture");

export function toolByKey(key: string): ToolInfo | undefined {
  return TOOLS.find((tool) => tool.key === key.toUpperCase());
}

export function toolInfo(id: ToolId): ToolInfo {
  return TOOLS.find((tool) => tool.id === id) ?? (TOOLS[0] as ToolInfo);
}
