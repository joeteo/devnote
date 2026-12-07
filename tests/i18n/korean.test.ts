import { describe, expect, it } from "vitest";
import { withObjectParticle, withSubjectParticle } from "../../src/shared/i18n/korean.js";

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

describe("withSubjectParticle", () => {
  it("버전 번호는 끝 숫자를 읽는 소리를 따른다", () => {
    expect(withSubjectParticle("0.2.0")).toBe("0.2.0이");
    expect(withSubjectParticle("0.1.5")).toBe("0.1.5가");
  });
});
