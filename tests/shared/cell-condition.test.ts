import { describe, expect, it } from "vitest";
import { cellConditionMet, cellConditionText, parseCellCondition } from "../../src/shared/table-formula/cell-condition.js";

describe("조건부 색 조건", () => {
  it("저장 글을 읽고 다시 쓴다. 16진수 값도 된다", () => {
    for (const text of [">100", "<0x10", "=5", "out:900~1100"]) expect(cellConditionText(parseCellCondition(text)!)).toBe(text);
    expect(parseCellCondition(">abc")).toBeNull();
    expect(parseCellCondition("out:1~")).toBeNull();
    expect(parseCellCondition("100")).toBeNull();
  });

  it("크다·작다·같다·범위 밖을 칸 숫자로 따지고, 숫자가 아닌 칸은 맞지 않는다", () => {
    expect(cellConditionMet(parseCellCondition(">100")!, 101)).toBe(true);
    expect(cellConditionMet(parseCellCondition(">100")!, 100)).toBe(false);
    expect(cellConditionMet(parseCellCondition("<0x10")!, 15)).toBe(true);
    expect(cellConditionMet(parseCellCondition("=0.3")!, 0.1 + 0.2)).toBe(true);
    const outside = parseCellCondition("out:900~1100")!;
    expect([899, 900, 1100, 1101].map((value) => cellConditionMet(outside, value))).toEqual([true, false, false, true]);
    expect(cellConditionMet(outside, null)).toBe(false);
  });
});
