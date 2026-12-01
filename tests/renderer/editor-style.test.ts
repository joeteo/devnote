import { describe, expect, it } from "vitest";
import { DEFAULT_STYLE, withRecentColor } from "../../src/renderer/image-editor/style.js";

describe("최근 색", () => {
  it("다른 색만 최근 순서로 8개까지 기억하고, 팔레트 색은 기록하지 않는다", () => {
    let style = DEFAULT_STYLE;
    for (let index = 0; index < 10; index += 1) style = withRecentColor(style, `#1234${index.toString(16).padStart(2, "0")}`);
    style = withRecentColor(style, "#f03e3e");
    expect(style.recentColors).toHaveLength(8);
    expect(style.recentColors[0]).toBe("#123409");
    expect(style.recentColors).not.toContain("#f03e3e");
  });
});
