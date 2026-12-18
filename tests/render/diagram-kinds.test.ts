import { afterEach, describe, expect, it } from "vitest";
import { diagramKindOf, diagramKinds } from "@shared/diagram/diagram-kinds.js";
import { setActiveLocale } from "@shared/i18n/index.js";
import { diagramSearchText } from "@shared/diagram/diagram-text.js";

describe("다이어그램 종류", () => {
  it("첫 줄 낱말로 종류를 가른다(주석·앞머리는 건너뛴다)", () => {
    expect(diagramKindOf("flowchart LR\n  A --> B")?.id).toBe("flowchart");
    expect(diagramKindOf("%% 설명\n---\ntitle: x\n---\nsequenceDiagram\n  A->>B: x")?.id).toBe("sequence");
    // 흐름도·시퀀스 밖(AI 가 쓴 상태도 등)은 종류가 없다. 그리기는 한다
    expect(diagramKindOf("stateDiagram-v2\n  [*] --> A")).toBeNull();
    expect(diagramKindOf("mindmap\n  root")).toBeNull();
  });

  it("그림에서 편집하는 흐름도·시퀀스·패킷과 코드로 쓰는 타이밍·레지스터를 내놓는다", () => {
    expect(diagramKinds().map((kind) => [kind.id, kind.engine, kind.editing])).toEqual([
      ["flowchart", "mermaid", "canvas"],
      ["sequence", "mermaid", "canvas"],
      ["packet", "mermaid", "canvas"],
      ["timing", "wavedrom", "code"],
      ["register", "wavedrom", "code"],
    ]);
  });

  afterEach(() => setActiveLocale("ko"));

  it("예시 코드는 자기 종류로 읽힌다", () => {
    for (const kind of diagramKinds()) expect(diagramKindOf(kind.sample)?.id).toBe(kind.id);
  });

  it("이름과 예시 글자는 화면 언어를 따른다", () => {
    setActiveLocale("en");
    const [flowchart, sequence] = diagramKinds();
    expect(flowchart?.name).toBe("Flowchart");
    expect(flowchart?.sample).toContain("A([Start]) --> B[Process]");
    expect(sequence?.sample).toContain("A->>B: Request");
    for (const kind of diagramKinds()) expect(diagramKindOf(kind.sample)?.id).toBe(kind.id);
  });
});

describe("다이어그램 검색 글자", () => {
  it("WaveDrom 은 신호·필드 이름과 데이터 글자를 남기고 파형 기호·설정은 뺀다", () => {
    const text = diagramSearchText("{reg: [{name: 'TX_EN', bits: 1, attr: 'RW'}], config: {hspace: 640}}");
    expect(text.split("\n")).toEqual(["TX_EN", "RW"]);
    const timing = diagramSearchText("{signal: [{name: 'SCLK', wave: 'p..'}, {name: 'SDA', wave: 'x3x', data: ['주소']}]}");
    expect(timing.split("\n")).toEqual(["SCLK", "SDA", "주소"]);
  });

  it("도형·화살표·메시지 글자는 남기고 문법 낱말·화살표·색은 뺀다", () => {
    const text = diagramSearchText([
      "flowchart TD",
      "  A([전원 인가]) --> B{센서 응답?}",
      "  B -->|아니요| C[오류 LED 점등]",
      "  style C fill:#FEE2E2,stroke:#EF4444",
    ].join("\n"));
    expect(text).toContain("전원 인가");
    expect(text).toContain("센서 응답?");
    expect(text).toContain("아니요");
    expect(text).toContain("오류 LED 점등");
    expect(text).not.toMatch(/flowchart|-->|FEE2E2|fill/);
  });

  it("시퀀스 메시지와 참여자 이름", () => {
    const text = diagramSearchText("sequenceDiagram\n  participant M as MCU\n  M->>S: I2C 읽기 요청");
    expect(text).toContain("MCU");
    expect(text).toContain("I2C 읽기 요청");
    expect(text).not.toMatch(/participant|sequenceDiagram/);
  });
});
