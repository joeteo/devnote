/**
 * 앱이 내놓는 다이어그램 종류(설계서 9.5절). 코드 첫 줄의 Mermaid 낱말로 가른다.
 * 편집기의 종류 고르기, 편집 화면 이름, AI 쓰기 검사가 같은 목록을 쓴다.
 */

export type DiagramKindId = "flowchart" | "sequence";

export interface DiagramKind {
  readonly id: DiagramKindId;
  readonly name: string;
  readonly description: string;
  /** 코드 첫 줄이 이 낱말로 시작하면 이 종류다 */
  readonly headers: readonly string[];
  /** 새로 넣을 때 든 예시. 글자는 도형의 역할을 이름으로 쓴다 */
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
      "  A([시작]) --> B[처리]",
      "  B --> C{조건?}",
      "  C -->|예| D[처리 A]",
      "  C -->|아니요| E[처리 B]",
    ].join("\n"),
  },
  {
    id: "sequence",
    name: "시퀀스",
    description: "장치 사이에 주고받는 메시지의 순서",
    headers: ["sequenceDiagram"],
    sample: [
      "sequenceDiagram",
      "  participant A",
      "  participant B",
      "  A->>B: 요청",
      "  B-->>A: 응답",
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

/** 코드의 종류. 흐름도·시퀀스가 아니면 null(그리기는 하고 [코드] 칸으로 고친다) */
export function diagramKindOf(source: string): DiagramKind | null {
  const word = headerWord(source);
  return word === null ? null : DIAGRAM_KINDS.find((kind) => kind.headers.includes(word)) ?? null;
}

export function diagramKindById(id: DiagramKindId): DiagramKind {
  const kind = DIAGRAM_KINDS.find((candidate) => candidate.id === id);
  if (kind === undefined) throw new Error(`모르는 다이어그램 종류: ${id}`);
  return kind;
}
