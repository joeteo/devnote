/**
 * 앱이 내놓는 다이어그램 종류(설계서 9.5절). 코드 첫 줄의 Mermaid 낱말로 가른다.
 * 편집기의 종류 고르기, 편집 화면 이름, AI 쓰기 검사가 같은 목록을 쓴다.
 */

export type DiagramKindId = "flowchart" | "state" | "sequence" | "packet" | "block";

export interface DiagramKind {
  readonly id: DiagramKindId;
  readonly name: string;
  readonly description: string;
  /** 코드 첫 줄이 이 낱말로 시작하면 이 종류다 */
  readonly headers: readonly string[];
  /** 새로 넣을 때 든 펌웨어 예시 */
  readonly sample: string;
}

export const DIAGRAM_KINDS: readonly DiagramKind[] = [
  {
    id: "flowchart",
    name: "흐름도",
    description: "처리 순서와 분기, 묶음으로 그리는 구조도",
    headers: ["flowchart", "graph"],
    sample: [
      "flowchart TD",
      "  A([전원 인가]) --> B[주변장치 초기화]",
      "  B --> C{센서 응답?}",
      "  C -->|예| D[측정 시작]",
      "  C -->|아니요| E[오류 LED 점등]",
    ].join("\n"),
  },
  {
    id: "state",
    name: "상태",
    description: "상태머신. 사건에 따라 넘어가는 상태",
    headers: ["stateDiagram-v2", "stateDiagram"],
    sample: [
      "stateDiagram-v2",
      "  state \"대기\" as IDLE",
      "  state \"측정\" as MEASURE",
      "  state \"오류\" as ERROR",
      "  [*] --> IDLE",
      "  IDLE --> MEASURE: 타이머 인터럽트",
      "  MEASURE --> IDLE: 측정 완료",
      "  MEASURE --> ERROR: 센서 무응답",
      "  ERROR --> IDLE: 재시도",
      "  MEASURE : entry / 센서 전원 켜기",
    ].join("\n"),
  },
  {
    id: "sequence",
    name: "시퀀스",
    description: "장치 사이에 주고받는 메시지의 순서",
    headers: ["sequenceDiagram"],
    sample: [
      "sequenceDiagram",
      "  participant M as MCU",
      "  participant S as 센서",
      "  M->>S: 측정 요청",
      "  S-->>M: 측정값",
    ].join("\n"),
  },
  {
    id: "packet",
    name: "패킷",
    description: "통신 프레임과 레지스터의 비트 구성",
    headers: ["packet-beta", "packet"],
    sample: ["packet-beta", "  0-7: \"STX\"", "  8-15: \"명령\"", "  16-23: \"길이\"", "  24-55: \"데이터\"", "  56-63: \"CRC8\""].join("\n"),
  },
  {
    id: "block",
    name: "블록",
    description: "메모리 맵처럼 칸을 쌓는 그림",
    headers: ["block-beta", "block"],
    sample: [
      "block-beta",
      "  columns 3",
      "  A0[\"0x0800_0000\"] B0[\"부트로더\"]:2",
      "  A1[\"0x0800_8000\"] B1[\"애플리케이션\"]:2",
      "  classDef address fill:none,stroke:none",
      "  class A0,A1 address",
    ].join("\n"),
  },
];

/** 주석(%%)·앞머리(---)를 건너뛴 첫 줄의 첫 낱말 */
function headerWord(source: string): string | null {
  let inFrontMatter = false;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (line === "---") {
      inFrontMatter = !inFrontMatter;
      continue;
    }
    if (inFrontMatter || line === "" || line.startsWith("%%")) continue;
    return line.split(/\s+/)[0] ?? null;
  }
  return null;
}

/** 코드의 종류. 다섯 종류가 아니면 null(그리기는 한다) */
export function diagramKindOf(source: string): DiagramKind | null {
  const word = headerWord(source);
  return word === null ? null : DIAGRAM_KINDS.find((kind) => kind.headers.includes(word)) ?? null;
}

export function diagramKindById(id: DiagramKindId): DiagramKind {
  const kind = DIAGRAM_KINDS.find((candidate) => candidate.id === id);
  if (kind === undefined) throw new Error(`모르는 다이어그램 종류: ${id}`);
  return kind;
}
