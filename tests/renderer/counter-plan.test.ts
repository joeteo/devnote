import { describe, expect, it } from "vitest";
import { plannedCounterNext, startCounterPlan, withStamp } from "../../src/renderer/image-editor/counter-plan.js";

describe("정한 다음 번호", () => {
  const plan = withStamp(withStamp(startCounterPlan(5), ["a1", "a2"], 5), ["b1", "b2"], 6);

  it("찍은 번호가 모두 남아 있으면 마지막 번호 + 1", () => {
    expect(plannedCounterNext(plan, new Set(["a1", "a2", "b1", "b2"]))).toBe(7);
  });

  it("마지막에 찍은 번호를 되돌리면 그 번호로 돌아간다", () => {
    expect(plannedCounterNext(plan, new Set(["a1", "a2"]))).toBe(6);
  });

  it("정한 뒤 찍은 번호가 모두 사라지면 정한 번호", () => {
    expect(plannedCounterNext(plan, new Set(["other"]))).toBe(5);
    expect(plannedCounterNext(startCounterPlan(3), new Set())).toBe(3);
  });
});
