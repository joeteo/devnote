import { describe, expect, it } from "vitest";
import { formulaReferences, nextReferenceColor } from "../../src/renderer/editor/table-formula-ranges.js";

describe("formulaReferences", () => {
  it("주소와 범위의 글 안 자리와 칸 범위, 같은 범위는 같은 색", () => {
    const references = formulaReferences("=A2*B2+SUM(A2:B3)+a2");
    expect(references.map((reference) => [reference.start, reference.end, reference.color])).toEqual([
      [1, 3, 0],
      [4, 6, 1],
      [11, 16, 2],
      [18, 20, 0],
    ]);
    expect(references[2]!.range).toEqual({ top: 1, left: 0, bottom: 2, right: 1 });
    expect(nextReferenceColor(references)).toBe(3);
  });

  it("거꾸로 쓴 범위도 위·왼쪽부터, 읽을 수 없는 식은 빈 목록", () => {
    expect(formulaReferences("=B3:A2")[0]!.range).toEqual({ top: 1, left: 0, bottom: 2, right: 1 });
    expect(formulaReferences("=A1 ? 2")).toEqual([]);
  });
});
