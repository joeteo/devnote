/** 이미지 편집 도구(설계서 5.2). 단축키는 한 글자다 */
export type ToolId = "select" | "rect" | "ellipse" | "arrow" | "line" | "pen" | "highlight" | "text" | "counter" | "mosaic" | "blur" | "crop";

export interface ToolInfo {
  readonly id: ToolId;
  readonly name: string;
  readonly key: string;
  /** 설정 패널 아래에 보이는 쓰는 법 */
  readonly hint: string;
}

/** 막대 순서. null 은 구분선 자리 */
export const TOOL_RAIL: readonly (ToolInfo | null)[] = [
  { id: "select", name: "선택", key: "V", hint: "누르면 고릅니다. 빈 곳에서 끌면 범위 안을 모두 고르고, Shift 를 누르고 누르면 더하거나 뺍니다." },
  null,
  { id: "rect", name: "사각형", key: "R", hint: "끌어서 그립니다. Shift 를 누르면 정사각형입니다." },
  { id: "ellipse", name: "동그라미", key: "O", hint: "끌어서 그립니다. Shift 를 누르면 정원입니다." },
  { id: "arrow", name: "화살표", key: "A", hint: "끌어서 그립니다. 고른 뒤 가운데 점을 끌면 휘어집니다." },
  { id: "line", name: "선", key: "L", hint: "끌어서 그립니다. 고른 뒤 가운데 점을 끌면 휘어집니다. Shift 를 누르면 15° 단위로 고정됩니다." },
  { id: "pen", name: "펜", key: "P", hint: "자유롭게 그립니다." },
  { id: "highlight", name: "형광펜", key: "H", hint: "반투명하게 칠해 아래 글자가 비칩니다." },
  { id: "text", name: "텍스트", key: "T", hint: "누르면 바로 씁니다. 끌면 그 폭에서 줄을 바꿉니다. 있는 글상자를 누르면 고칩니다." },
  { id: "counter", name: "번호", key: "N", hint: "누를 때마다 다음 번호를 찍습니다. 번호를 고르고 숫자 키를 누르면 그 번호로 바뀝니다." },
  null,
  { id: "mosaic", name: "모자이크", key: "M", hint: "끌어서 가릴 영역을 정합니다. 저장하면 원본 픽셀이 실제로 뭉개집니다." },
  { id: "blur", name: "블러", key: "B", hint: "끌어서 흐릴 영역을 정합니다. 저장하면 원본 픽셀이 실제로 흐려집니다." },
  null,
  { id: "crop", name: "자르기", key: "C", hint: "모서리·변 손잡이를 끌어 범위를 정하고, 틀 안을 끌면 옮깁니다. 바깥을 누르거나 Enter 로 적용하고 Esc 로 취소합니다." },
];

export const TOOLS: readonly ToolInfo[] = TOOL_RAIL.filter((tool): tool is ToolInfo => tool !== null);

export function toolByKey(key: string): ToolInfo | undefined {
  return TOOLS.find((tool) => tool.key === key.toUpperCase());
}

export function toolInfo(id: ToolId): ToolInfo {
  return TOOLS.find((tool) => tool.id === id) ?? (TOOLS[0] as ToolInfo);
}
