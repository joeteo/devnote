import { describe, expect, it } from "vitest";
import { figureRatio } from "@shared/render/figure-ratio.js";

describe("나란히 놓은 이미지의 폭 비중", () => {
  it("가로세로 비율이다. 높이를 맞추면 폭이 이 비율로 나뉜다", () => {
    expect(figureRatio(1600, 900)).toBe("1.7778");
    expect(figureRatio("390", "844")).toBe("0.4621");
  });

  it("크기를 모르면 null 이라 같은 비중으로 나눈다", () => {
    expect(figureRatio(null, 900)).toBeNull();
    expect(figureRatio(1600, 0)).toBeNull();
    expect(figureRatio(undefined, undefined)).toBeNull();
  });
});
