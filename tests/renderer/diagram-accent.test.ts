import { describe, expect, it } from "vitest";
import { DIAGRAM_ACCENTS } from "../../src/renderer/diagram/diagram-theme.js";
import { accentOf, blockIdOfNode, blockIdsOf, withAccent } from "../../src/renderer/diagram/diagram-accent.js";

const RED = DIAGRAM_ACCENTS[2]!;
const YELLOW = DIAGRAM_ACCENTS[0]!;

describe("다이어그램 강조", () => {
  it("흐름도·블록은 style 줄 하나로 칠하고 바꾸고 지운다", () => {
    const painted = withAccent("flowchart TD\n  A --> B", { via: "style", id: "B" }, RED);
    expect(painted).toBe("flowchart TD\n  A --> B\n  style B fill:#FEE2E2,stroke:#EF4444");
    const repainted = withAccent(painted, { via: "style", id: "B" }, YELLOW);
    expect(repainted.match(/style B/g)).toHaveLength(1);
    expect(accentOf(repainted, { via: "style", id: "B" })).toBe(YELLOW);
    expect(withAccent(repainted, { via: "style", id: "B" }, null)).toBe("flowchart TD\n  A --> B");
  });

  it("상태는 classDef·class 줄로 칠하고, 쓰지 않는 classDef 는 지운다", () => {
    const painted = withAccent("stateDiagram-v2\n  [*] --> IDLE", { via: "class", id: "IDLE" }, RED);
    expect(painted).toContain("class IDLE accent2");
    expect(painted).toContain("classDef accent2 fill:#FEE2E2,stroke:#EF4444");
    expect(accentOf(painted, { via: "class", id: "IDLE" })).toBe(RED);
    expect(withAccent(painted, { via: "class", id: "IDLE" }, null)).toBe("stateDiagram-v2\n  [*] --> IDLE");
  });

  it("블록 칸 id 를 코드에서 찾고, 그림 요소 id 에서 칸 id 를 가려낸다", () => {
    const code = 'block-beta\n  columns 3\n  A0["0x0800_0000"] B0["부트로더"]:2\n  B10["앱"]\n  classDef address fill:none';
    expect(blockIdsOf(code)).toEqual(["A0", "B0", "B10"]);
    expect(blockIdOfNode("mermaid-3-B0", code)).toBe("B0");
    expect(blockIdOfNode("mermaid-3-B10", code)).toBe("B10");
    expect(blockIdOfNode("mermaid-3-zz", code)).toBeNull();
  });
});
