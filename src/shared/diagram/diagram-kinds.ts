import { diagramText } from "./messages/index.js";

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

/** 종류마다 이름·설명·예시. 글자는 화면 언어를 따르므로 부를 때 만든다 */
export function diagramKinds(): readonly DiagramKind[] {
  const text = diagramText();
  return [
    {
      id: "flowchart",
      name: text.flowchartName,
      description: text.flowchartDescription,
      headers: ["flowchart", "graph"],
      sample: [
        "flowchart TD",
        `  A([${text.sampleStart}]) --> B[${text.sampleProcess}]`,
        `  B --> C{${text.sampleCondition}}`,
        `  C -->|${text.sampleYes}| D[${text.sampleProcessA}]`,
        `  C -->|${text.sampleNo}| E[${text.sampleProcessB}]`,
      ].join("\n"),
    },
    {
      id: "sequence",
      name: text.sequenceName,
      description: text.sequenceDescription,
      headers: ["sequenceDiagram"],
      sample: ["sequenceDiagram", "  participant A", "  participant B", `  A->>B: ${text.sampleRequest}`, `  B-->>A: ${text.sampleResponse}`].join("\n"),
    },
  ];
}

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
  return word === null ? null : diagramKinds().find((kind) => kind.headers.includes(word)) ?? null;
}

export function diagramKindById(id: DiagramKindId): DiagramKind {
  const kind = diagramKinds().find((candidate) => candidate.id === id);
  if (kind === undefined) throw new Error(`Unknown diagram kind: ${id}`);
  return kind;
}
