import { describe, expect, it } from "vitest";
import { DIAGRAM_ACCENTS } from "../../src/renderer/diagram/diagram-theme.js";
import { accentOf, accentTargetOfEntity, withAccent } from "../../src/renderer/diagram/diagram-accent.js";

const RED = DIAGRAM_ACCENTS[2]!;
const YELLOW = DIAGRAM_ACCENTS[0]!;

describe("다이어그램 강조", () => {
  it("흐름도 도형은 style 줄 하나로 칠하고 바꾸고 지운다", () => {
    const painted = withAccent("flowchart TD\n  A --> B", { id: "B" }, RED);
    expect(painted).toBe("flowchart TD\n  A --> B\n  style B fill:#FEE2E2,stroke:#EF4444");
    const repainted = withAccent(painted, { id: "B" }, YELLOW);
    expect(repainted.match(/style B/g)).toHaveLength(1);
    expect(accentOf(repainted, { id: "B" })).toBe(YELLOW);
    expect(withAccent(repainted, { id: "B" }, null)).toBe("flowchart TD\n  A --> B");
  });

  it("칠할 수 있는 것은 흐름도 도형뿐이다", () => {
    expect(accentTargetOfEntity("node:B")).toEqual({ id: "B" });
    expect(accentTargetOfEntity("edge:A->B#0")).toBeNull();
    expect(accentTargetOfEntity("participant:A")).toBeNull();
  });
});
