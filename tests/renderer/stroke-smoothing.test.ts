import { describe, expect, it } from "vitest";
import { simplifyPoints, smoothPoints, straightStroke, type Point } from "../../src/renderer/image-editor/stroke-smoothing.js";

const jagged: Point[] = Array.from({ length: 40 }, (_, index) => [index * 5, index % 2 === 0 ? 0 : 6]);

const roughness = (points: readonly Point[]): number =>
  points.slice(1).reduce((sum, point, index) => sum + Math.abs(point[1] - (points[index]?.[1] ?? 0)), 0);

describe("손떨림 보정", () => {
  it("점 수와 시작점은 그대로 두고 떨림을 줄인다", () => {
    const smoothed = smoothPoints(jagged);
    expect(smoothed).toHaveLength(jagged.length);
    expect(smoothed[0]).toEqual(jagged[0]);
    expect(roughness(smoothed)).toBeLessThan(roughness(jagged) / 2);
  });

  it("일직선 위의 점은 빼고 꺾인 곳은 남긴다", () => {
    const line: Point[] = [[0, 0], [10, 0], [20, 0], [30, 0], [30, 10], [30, 20]];
    expect(simplifyPoints(line, 0.5)).toEqual([[0, 0], [30, 0], [30, 20]]);
  });

  it("Shift 로 그으면 더 많이 움직인 쪽으로 곧게 편다", () => {
    expect(straightStroke([[0, 0], [40, 3], [100, 8]])).toEqual([[0, 0], [100, 0]]);
    expect(straightStroke([[0, 0], [5, 60]])).toEqual([[0, 0], [0, 60]]);
  });
});
