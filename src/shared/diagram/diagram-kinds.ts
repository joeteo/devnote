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
  /** 새로 넣을 때 든 예시. 글자는 도형의 역할을 이름으로 쓴다 */
  readonly sample: string;
  /** 종류 고르기(넣기)에 내놓는다. 아니면 이미 있는 그림(AI 가 쓴 것 등)을 그리고 고치기만 한다 */
  readonly offered: boolean;
}

export const DIAGRAM_KINDS: readonly DiagramKind[] = [
  {
    id: "flowchart",
    name: "흐름도",
    description: "처리 순서와 분기, 묶음으로 그리는 구조도",
    headers: ["flowchart", "graph"],
    offered: true,
    sample: [
      "flowchart TD",
      "  A([시작]) --> B[처리]",
      "  B --> C{조건?}",
      "  C -->|예| D[처리 A]",
      "  C -->|아니요| E[처리 B]",
    ].join("\n"),
  },
  {
    id: "state",
    name: "상태",
    description: "상태머신. 사건에 따라 넘어가는 상태",
    headers: ["stateDiagram-v2", "stateDiagram"],
    offered: false,
    sample: [
      "stateDiagram-v2",
      "  state \"상태 A\" as A",
      "  state \"상태 B\" as B",
      "  [*] --> A",
      "  A --> B: 이벤트",
      "  B --> A: 이벤트",
      "  B --> B: 타임아웃",
    ].join("\n"),
  },
  {
    id: "sequence",
    name: "시퀀스",
    description: "장치 사이에 주고받는 메시지의 순서",
    headers: ["sequenceDiagram"],
    offered: true,
    sample: [
      "sequenceDiagram",
      "  participant A",
      "  participant B",
      "  A->>B: 요청",
      "  B-->>A: 응답",
    ].join("\n"),
  },
  {
    id: "packet",
    name: "패킷",
    description: "통신 프레임과 레지스터의 비트 구성",
    headers: ["packet-beta", "packet"],
    offered: false,
    sample: ["packet-beta", "  0-7: \"필드 1\"", "  8-15: \"필드 2\"", "  16-31: \"필드 3\""].join("\n"),
  },
  {
    id: "block",
    name: "블록",
    description: "메모리 맵처럼 칸을 쌓는 그림",
    headers: ["block-beta", "block"],
    offered: false,
    sample: [
      "block-beta",
      "  columns 1",
      "  B0[\"블록 1\"]",
      "  B1[\"블록 2\"]",
    ].join("\n"),
  },
];

/** 종류 고르기에 내놓는 종류 */
export const OFFERED_DIAGRAM_KINDS: readonly DiagramKind[] = DIAGRAM_KINDS.filter((kind) => kind.offered);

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
