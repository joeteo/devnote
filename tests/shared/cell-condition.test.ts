import { describe, expect, it } from "vitest";
import { cellConditionMet, cellConditionText, parseCellCondition } from "../../src/shared/table-formula/cell-condition.js";

describe("조건부 색 조건", () => {
  it("저장 글을 읽고 다시 쓴다. 16진수 값도 된다", () => {
    for (const text of [">100", ">=0x10", "<0x10", "<=5", "=5", "=FAIL", "!=PASS", "has:ERR", "in:900~1100", "out:900~1100"]) expect(cellConditionText(parseCellCondition(text)!)).toBe(text);
    expect(parseCellCondition(">abc")).toBeNull();
    expect(parseCellCondition("out:1~")).toBeNull();
    expect(parseCellCondition("100")).toBeNull();
    expect(parseCellCondition(">FAIL")).toBeNull();
    expect(cellConditionText(parseCellCondition("=FAIL")!)).toBe("=FAIL");
  });

  it("크다·이상·작다·이하·같다·범위 안·밖을 칸 숫자로 따지고, 숫자가 아닌 칸은 맞지 않는다", () => {
    expect(cellConditionMet(parseCellCondition(">100")!, 101, String(101))).toBe(true);
    expect(cellConditionMet(parseCellCondition(">100")!, 100, String(100))).toBe(false);
    expect(cellConditionMet(parseCellCondition("<0x10")!, 15, String(15))).toBe(true);
    expect(cellConditionMet(parseCellCondition("=0.3")!, 0.1 + 0.2, String(0.1 + 0.2))).toBe(true);
    expect([999999, 1000000, 1000001].map((value) => cellConditionMet(parseCellCondition(">=1000000")!, value, String(value)))).toEqual([false, true, true]);
    expect([4, 5, 6].map((value) => cellConditionMet(parseCellCondition("<=5")!, value, String(value)))).toEqual([true, true, false]);
    // 범위 안은 경계를 포함하고 범위 밖은 그 반대다
    const outside = parseCellCondition("out:900~1100")!;
    const inside = parseCellCondition("in:900~1100")!;
    expect([899, 900, 1100, 1101].map((value) => cellConditionMet(outside, value, String(value)))).toEqual([true, false, false, true]);
    expect([899, 900, 1100, 1101].map((value) => cellConditionMet(inside, value, String(value)))).toEqual([false, true, true, false]);
    expect(cellConditionMet(outside, null, "")).toBe(false);
  });

  it("= 는 글도 비교한다. 앞뒤 공백·대소문자는 가리지 않고, 숫자 값은 숫자로 비교한다", () => {
    const fail = parseCellCondition("=fail")!;
    expect(["FAIL", " Fail ", "PASS", "FAILED"].map((text) => cellConditionMet(fail, null, text))).toEqual([true, true, false, false]);
    expect(cellConditionMet(parseCellCondition("=0x10")!, 16, "16")).toBe(true);
    expect(cellConditionMet(parseCellCondition(">0")!, null, "FAIL")).toBe(false);
  });

  it("≠·포함은 글을 대소문자 없이 따지고 빈 칸은 칠하지 않는다", () => {
    const notPass = parseCellCondition("!=PASS")!;
    expect(["FAIL", "pass", "", "NG"].map((text) => cellConditionMet(notPass, null, text))).toEqual([true, false, false, true]);
    const hasError = parseCellCondition("has:err")!;
    expect(["I2C ERR", "ok", "", "Error 3"].map((text) => cellConditionMet(hasError, null, text))).toEqual([true, false, false, true]);
    expect(parseCellCondition("has:")).toBeNull();
  });
});
