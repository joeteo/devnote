import { describe, expect, it } from "vitest";
import { DIAGRAM_KINDS, OFFERED_DIAGRAM_KINDS, diagramKindOf } from "@shared/diagram/diagram-kinds.js";
import { diagramSearchText } from "@shared/diagram/diagram-text.js";

describe("다이어그램 종류", () => {
  it("첫 줄 낱말로 종류를 가른다(주석·앞머리는 건너뛴다)", () => {
    expect(diagramKindOf("flowchart LR\n  A --> B")?.id).toBe("flowchart");
    expect(diagramKindOf("%% 설명\n---\ntitle: x\n---\nsequenceDiagram\n  A->>B: x")?.id).toBe("sequence");
    expect(diagramKindOf("stateDiagram-v2\n  [*] --> A")?.id).toBe("state");
    expect(diagramKindOf("mindmap\n  root")).toBeNull();
  });

  it("넣기 목록에는 흐름도·시퀀스만 내놓는다(상태·패킷·블록은 그리고 고치기만)", () => {
    expect(OFFERED_DIAGRAM_KINDS.map((kind) => kind.id)).toEqual(["flowchart", "sequence"]);
  });

  it("예시 코드는 자기 종류로 읽힌다", () => {
    for (const kind of DIAGRAM_KINDS) expect(diagramKindOf(kind.sample)?.id).toBe(kind.id);
  });
});

describe("다이어그램 검색 글자", () => {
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
