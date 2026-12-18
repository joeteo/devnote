import { diagramEngineOf, type DiagramEngine } from "./diagram-engine.js";
import { diagramText } from "./messages/index.js";
import { readWaveJson } from "./wavedrom-render.js";

/**
 * 앱이 내놓는 다이어그램 종류(설계서 9.5절). Mermaid 는 코드 첫 줄의 낱말로, WaveDrom 은 signal·reg 로 가른다.
 * 편집기의 종류 고르기, 편집 화면 이름, AI 쓰기 검사가 같은 목록을 쓴다.
 */

export type DiagramKindId = "flowchart" | "sequence" | "packet" | "timing" | "register";

/** canvas: 그림 위에서 고친다. code: 코드로 쓰고 미리보기로 본다(레지스터는 필드 고치기 창을 함께 둔다) */
export type DiagramEditing = "canvas" | "code";

export interface DiagramKind {
  readonly id: DiagramKindId;
  readonly name: string;
  readonly description: string;
  readonly engine: DiagramEngine;
  readonly editing: DiagramEditing;
  /** Mermaid: 코드 첫 줄이 이 낱말로 시작하면 이 종류다 */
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
      engine: "mermaid",
      editing: "canvas",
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
      engine: "mermaid",
      editing: "canvas",
      headers: ["sequenceDiagram"],
      sample: ["sequenceDiagram", "  participant A", "  participant B", `  A->>B: ${text.sampleRequest}`, `  B-->>A: ${text.sampleResponse}`].join("\n"),
    },
    {
      id: "packet",
      name: text.packetName,
      description: text.packetDescription,
      engine: "mermaid",
      editing: "canvas",
      headers: ["packet", "packet-beta"],
      // 통신 프레임. 숫자는 바이트 자리이고 한 줄에 16바이트를 둔다
      sample: [
        "---",
        "config:",
        "  packet:",
        "    bitsPerRow: 16",
        "---",
        "packet",
        '  0: "STX"',
        `  1: "${text.sampleLength}"`,
        `  2: "${text.sampleCommand}"`,
        `  3-12: "${text.sampleData}"`,
        '  13-14: "CRC"',
        '  15: "ETX"',
      ].join("\n"),
    },
    {
      id: "timing",
      name: text.timingName,
      description: text.timingDescription,
      engine: "wavedrom",
      editing: "code",
      headers: [],
      sample: [
        "{signal: [",
        "  {name: 'CLK', wave: 'p.......'},",
        "  {name: 'CS', wave: '10.....1'},",
        "  {name: 'MOSI', wave: 'x3.4.5.x', data: ['CMD', 'ADDR', 'DATA']},",
        "  {name: 'MISO', wave: 'z.....3z', data: ['RESP']},",
        "]}",
      ].join("\n"),
    },
    {
      id: "register",
      name: text.registerName,
      description: text.registerDescription,
      engine: "wavedrom",
      editing: "code",
      headers: [],
      sample: [
        "{reg: [",
        "  {name: 'EN', bits: 1, attr: 'RW'},",
        "  {name: 'MODE', bits: 2, attr: 'RW'},",
        "  {bits: 3},",
        "  {name: 'IRQ', bits: 1, attr: 'RO'},",
        "  {name: 'BUSY', bits: 1, attr: 'RO'},",
        "], config: {hspace: 480}}",
      ].join("\n"),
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

/** 코드의 종류. 앱이 내놓는 종류가 아니면 null(그리기는 하고 [코드] 칸으로 고친다) */
export function diagramKindOf(source: string): DiagramKind | null {
  if (diagramEngineOf(source) === "wavedrom") {
    const read = readWaveJson(source);
    return read.ok ? diagramKindById(read.kind) : null;
  }
  const word = headerWord(source);
  return word === null ? null : diagramKinds().find((kind) => kind.headers.includes(word)) ?? null;
}

export function diagramKindById(id: DiagramKindId): DiagramKind {
  const kind = diagramKinds().find((candidate) => candidate.id === id);
  if (kind === undefined) throw new Error(`Unknown diagram kind: ${id}`);
  return kind;
}
