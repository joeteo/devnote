import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { END_CLEAR, curvePath, curveRatio, curveRoute, pickSite, sitesOf, type Pt } from "../../src/renderer/image-editor/connectors.js";

/** 점에서 꺾은선까지 거리 */
function toPolyline([px, py]: Pt, line: readonly Pt[]): number {
  return Math.min(
    ...line.slice(1).map(([bx, by], index) => {
      const [ax, ay] = line[index] as Pt;
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length));
      return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
    }),
  );
}

/** a 의 점이 b 꺾은선에서 가장 멀리 떨어진 거리 */
const farthest = (a: readonly Pt[], b: readonly Pt[]): number => Math.max(...a.map((point) => toPolyline(point, b)));

describe("곡선 연결선", () => {
  it("묶인 두 끝의 자동 곡선 가운데에 점을 두어도 모양이 그대로다(조절점을 처음 잡아도 튀지 않는다)", () => {
    const start: Pt = [100, 100];
    const end: Pt = [500, 400];
    const auto = curvePath(start, [1, 0], end, [-1, 0], []);
    const middle = auto[(auto.length - 1) / 2] as Pt;
    const held = curvePath(start, [1, 0], end, [-1, 0], [curveRatio(start, end, middle)]);
    expect(farthest(auto, held)).toBeLessThan(2);
    expect(farthest(held, auto)).toBeLessThan(2);
  });

  it("곡선 점은 고른 간격이라 끝 토막이 화살표 머리가 줄지 않을 만큼 길고, 곡선 가운데(매듭)를 지난다", () => {
    const start: Pt = [100, 100];
    const end: Pt = [500, 400];
    const path = curvePath(start, [1, 0], end, [-1, 0], [[0.3, 0.15]]);
    const route = curveRoute(start, [1, 0], end, [-1, 0], [[0.3, 0.15]]);
    const length = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // 곡선 길이로 나누므로 곧은 토막은 조금 짧다
    expect(length(route[0] as Pt, route[1] as Pt)).toBeGreaterThanOrEqual(END_CLEAR * 0.9);
    expect(length(route.at(-1) as Pt, route.at(-2) as Pt)).toBeGreaterThanOrEqual(END_CLEAR * 0.9);
    expect(route).toContainEqual(path[(path.length - 1) / 2]);
    // 토막 길이가 고르다(꺾여 보이지 않는다)
    const steps = route.slice(1).map((point, index) => length(route[index] as Pt, point));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.3);
  });

  it("묶인 끝은 변에 수직으로 나가고 들어온다", () => {
    const route = curveRoute([0, 0], [0, 1], [300, 300], [0, -1], [[0.3, 40]]);
    const [first, second] = route as [Pt, Pt];
    const [beforeLast, last] = route.slice(-2) as [Pt, Pt];
    expect(Math.abs(second[0] - first[0])).toBeLessThan(Math.abs(second[1] - first[1]));
    expect(Math.abs(last[0] - beforeLast[0])).toBeLessThan(Math.abs(last[1] - beforeLast[1]));
  });
});

describe("연결점", () => {
  const shape = (type: string, id = type): ExcalidrawElement => ({ id, type, x: 0, y: 0, width: 200, height: 100, angle: 0, isDeleted: false }) as unknown as ExcalidrawElement;

  it("사각형은 변마다 세 곳, 동그라미·마름모는 여덟 곳이고 모두 테두리 위다", () => {
    expect(sitesOf(shape("rectangle"))).toHaveLength(12);
    const ellipse = sitesOf(shape("ellipse"));
    expect(ellipse).toHaveLength(8);
    for (const { at } of ellipse) expect(((at[0] - 100) / 100) ** 2 + ((at[1] - 50) / 50) ** 2).toBeCloseTo(1, 6);
    const diamond = sitesOf(shape("diamond"));
    expect(diamond).toHaveLength(8);
    for (const { at } of diamond) expect(Math.abs(at[0] - 100) / 100 + Math.abs(at[1] - 50) / 50).toBeCloseTo(1, 6);
  });

  it("연결점 가까이면 그 점에 달라붙고, 그 밖은 놓은 자리에 붙는다", () => {
    const rect = shape("rectangle");
    expect(pickSite([rect], [52, 3], 8)).toMatchObject({ side: "top", spot: 0.25, at: [50, 0], snapped: true });
    expect(pickSite([rect], [80, 4], 8)).toMatchObject({ side: "top", spot: 0.4, at: [80, 0], snapped: false });
    // 동그라미는 놓은 자리의 테두리 점이다
    const free = pickSite([shape("ellipse")], [130, 10], 8);
    expect(free).toMatchObject({ side: "top", snapped: false });
    const [x = 0, y = 0] = free?.at ?? [];
    expect(x).toBeCloseTo(130, 6);
    expect(((x - 100) / 100) ** 2 + ((y - 50) / 50) ** 2).toBeCloseTo(1, 6);
  });
});
