import { describe, expect, it } from "vitest";
import { withObjectParticle } from "../../src/renderer/shell/korean.js";

describe("withObjectParticle", () => {
  it("받침에 따라 을/를을 고른다", () => {
    expect(withObjectParticle("'출발'")).toBe("'출발'을");
    expect(withObjectParticle("'노트'")).toBe("'노트'를");
    expect(withObjectParticle("노트 3개")).toBe("노트 3개를");
  });

  it("숫자는 읽는 소리를 따른다", () => {
    expect(withObjectParticle("'WSL2'")).toBe("'WSL2'를");
    expect(withObjectParticle("'버전 1'")).toBe("'버전 1'을");
  });

  it("영문으로 끝나면 둘 다 적는다", () => {
    expect(withObjectParticle("'Docker'")).toBe("'Docker'을(를)");
  });
});
