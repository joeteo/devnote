import { describe, expect, it } from "vitest";
import { cycleValues, editableWaves, paintedWave, withWave } from "../../src/renderer/diagram/fields/timing-waves.js";

describe("타이밍 파형 칠하기", () => {
  it("0·1·x·z 로만 된 신호만 고칠 수 있고, 묶음이 있으면 아무것도 고치지 않는다", () => {
    const source = "{signal: [{name: 'CLK', wave: 'p...'}, {}, {name: 'CS', wave: '10.1'}, {name: 'D', wave: 'x3.x', data: ['A']}, {name: 'E', wave: '01', phase: 0.5}]}";
    expect([...editableWaves(source)]).toEqual([[2, "10.1"]]);
    expect(editableWaves("{signal: [{name: 'A', wave: '01'}, ['G', {name: 'B', wave: '10'}]]}").size).toBe(0);
  });

  it("칸을 칠하면 이어지는 같은 값은 '.' 로 쓰고, 신호 길이를 넘지 않는다", () => {
    expect(cycleValues(".1.0")).toEqual(["x", "1", "1", "0"]);
    expect(paintedWave("10.....1", 2, 4, "1")).toBe("101..0.1");
    expect(paintedWave("0...", 3, 9, "1")).toBe("0..1");
    expect(paintedWave("1.0.", 0, 3, "0")).toBe("0...");
  });

  it("그 신호의 wave 글만 바꿔 쓰고 주석·모양은 그대로 둔다", () => {
    const source = "{signal: [\n  {name: 'A', wave: '01'}, // 켜기\n  {wave: \"10\", name: 'B'},\n]}";
    expect(withWave(source, 1, "1.")).toBe("{signal: [\n  {name: 'A', wave: '01'}, // 켜기\n  {wave: \"1.\", name: 'B'},\n]}");
    expect(withWave(source, 5, "1")).toBeNull();
  });
});
