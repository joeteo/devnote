import { describe, expect, it } from "vitest";
import { writtenBeforeLanguages } from "../../src/shared/app-settings.js";

describe("writtenBeforeLanguages", () => {
  it("언어 항목이 없는 설정 파일은 0.1 판이 쓴 것이다", () => {
    expect(writtenBeforeLanguages({ theme: "dark", vaultPath: "C:\\notes" })).toBe(true);
  });

  it("언어를 골랐거나 아직 고르지 않았다고 적은 파일은 그 뒤 판이 쓴 것이다", () => {
    expect(writtenBeforeLanguages({ language: "en" })).toBe(false);
    expect(writtenBeforeLanguages({ language: null })).toBe(false);
  });
});
