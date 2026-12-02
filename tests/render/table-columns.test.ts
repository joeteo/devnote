import { describe, expect, it } from "vitest";
import { columnPercents, parseColumnWidths, roundToHundred } from "@shared/render/table-columns.js";

describe("표 열 너비", () => {
  it("정한 적 없으면 null(균등)", () => {
    expect(columnPercents([null, null, null])).toBeNull();
  });

  it("새로 더한 열은 다른 열의 평균을 받고 합은 100 이다", () => {
    expect(columnPercents([50, 30, 20, null])).toEqual([38, 22, 15, 25]);
    expect(columnPercents([34, 33, 33, null])?.reduce((sum, width) => sum + width, 0)).toBe(100);
  });

  it("열을 지워 합이 모자라면 비율대로 늘린다", () => {
    expect(columnPercents([20, 30])).toEqual([40, 60]);
  });

  it("정수로 나눠도 합은 정확히 100, 열마다 최소 1", () => {
    expect(roundToHundred([1, 1, 1])).toEqual([34, 33, 33]);
    const many = roundToHundred([...new Array<number>(30).fill(1), 1000]);
    expect(many.reduce((sum, width) => sum + width, 0)).toBe(100);
    expect(Math.min(...many)).toBe(1);
  });

  it("data-width 를 읽는다", () => {
    expect(parseColumnWidths("60,40")).toEqual([60, 40]);
    expect(parseColumnWidths("60px")).toBeNull();
    expect(parseColumnWidths(null)).toBeNull();
  });
});
