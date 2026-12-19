import { describe, expect, it } from "vitest";
import { withTimingText } from "../../src/renderer/diagram/fields/timing-texts.js";

describe("타이밍 글자 고치기", () => {
  const source = "{signal: [\n  {name: 'CLK', wave: 'p...'}, // 클록\n  {},\n  {wave: 'x3.4', \"name\": \"MOSI\", data: ['CMD', \"ADDR\"]},\n]}";

  it("신호 이름과 데이터 글자만 바꾸고 주석·모양은 그대로 둔다", () => {
    expect(withTimingText(source, { kind: "name", lane: 0, index: 0 }, "SCK")).toBe(source.replace("'CLK'", "'SCK'"));
    expect(withTimingText(source, { kind: "name", lane: 2, index: 0 }, "SDA")).toBe(source.replace('"MOSI"', '"SDA"'));
    expect(withTimingText(source, { kind: "data", lane: 2, index: 1 }, "REG")).toBe(source.replace('"ADDR"', '"REG"'));
    expect(withTimingText(source, { kind: "data", lane: 2, index: 0 }, "it's")).toBe(source.replace("'CMD'", "'it\\'s'"));
  });

  it("이름이 없던 신호는 이름을 넣고, 없는 자리나 묶음이 있는 코드는 고치지 않는다", () => {
    expect(withTimingText(source, { kind: "name", lane: 1, index: 0 }, "GAP")).toContain("{name: 'GAP', },");
    expect(withTimingText(source, { kind: "data", lane: 2, index: 5 }, "X")).toBeNull();
    expect(withTimingText("{signal: [{name: 'A', wave: '01'}, ['G', {name: 'B', wave: '10'}]]}", { kind: "name", lane: 0, index: 0 }, "Z")).toBeNull();
  });
});
