import { describe, expect, it } from "vitest";
import { normalizeAppearance } from "../../src/shared/app-settings.js";

describe("본문 줄 간격·제목 위 여백", () => {
  it("없거나 틀린 값은 보통으로 읽는다", () => {
    expect(normalizeAppearance({})).toMatchObject({ lineSpacing: "normal", headingSpacing: "normal" });
    expect(normalizeAppearance({ lineSpacing: "huge", headingSpacing: 2 })).toMatchObject({ lineSpacing: "normal", headingSpacing: "normal" });
  });

  it("고른 단계를 그대로 읽는다", () => {
    expect(normalizeAppearance({ lineSpacing: "extraNarrow", headingSpacing: "extraWide" })).toMatchObject({ lineSpacing: "extraNarrow", headingSpacing: "extraWide" });
  });
});
