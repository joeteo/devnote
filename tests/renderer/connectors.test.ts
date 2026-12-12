import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { END_CLEAR, connectorRoute, curvePath, curveRatio, curveRoute, isBindable, pickSite, sitesOf, type ConnectorData, type Pt } from "../../src/renderer/image-editor/connectors.js";
import { BASE_ID, EFFECT_OVERLAY_PREFIX } from "../../src/renderer/image-editor/frame-ids.js";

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


  it("곡선 점은 촘촘하고 곡선 가운데(매듭)를 지나며, 끝은 곧은 토막 없이 붙은 변과 직각으로 떠난다", () => {
    const start: Pt = [100, 100];
    const end: Pt = [500, 400];
    const path = curvePath(start, [1, 0], end, [-1, 0], [[0.3, 0.15]]);
    const route = curveRoute(start, [1, 0], end, [-1, 0], [[0.3, 0.15]]);
    const length = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    expect(route[0]).toEqual(start);
    expect(route.at(-1)).toEqual(end);
    expect(route).toContainEqual(path[(path.length - 1) / 2]);
    // 첫 토막은 변과 직각(오른쪽)으로, 마지막 토막은 끝 변으로 들어간다
    const [first = start, second = start] = route;
    expect(Math.abs(second[1] - first[1]) / length(first, second)).toBeLessThan(0.2);
    expect(second[0]).toBeGreaterThan(first[0]);
    // 토막이 짧다(꺾여 보이지 않는다)
    const steps = route.slice(1).map((point, index) => length(route[index] as Pt, point));
    expect(Math.max(...steps)).toBeLessThan(8);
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


  it("연결점은 도형마다 변 가운데 네 곳이고 모두 테두리 위다", () => {
    expect(sitesOf(shape("rectangle")).map(({ side, at }) => [side, at])).toEqual([
      ["top", [100, 0]],
      ["right", [200, 50]],
      ["bottom", [100, 100]],
      ["left", [0, 50]],
    ]);
    const ellipse = sitesOf(shape("ellipse"));
    expect(ellipse).toHaveLength(4);
    for (const { at } of ellipse) expect(((at[0] - 100) / 100) ** 2 + ((at[1] - 50) / 50) ** 2).toBeCloseTo(1, 6);
    const diamond = sitesOf(shape("diamond"));
    expect(diamond).toHaveLength(4);
    for (const { at } of diamond) expect(Math.abs(at[0] - 100) / 100 + Math.abs(at[1] - 50) / 50).toBeCloseTo(1, 6);
  });

  it("연결점 가까이면 그 점에 달라붙고, 그 밖은 놓은 자리에 붙는다", () => {
    const rect = shape("rectangle");
    expect(pickSite([rect], [97, 3], 8)).toMatchObject({ side: "top", spot: 0.5, at: [100, 0], snapped: true });
    expect(pickSite([rect], [80, 4], 8)).toMatchObject({ side: "top", spot: 0.4, at: [80, 0], snapped: false });
    // 동그라미는 놓은 자리의 테두리 점이다
    const free = pickSite([shape("ellipse")], [130, 10], 8);
    expect(free).toMatchObject({ side: "top", snapped: false });
    const [x = 0, y = 0] = free?.at ?? [];
    expect(x).toBeCloseTo(130, 6);
    expect(((x - 100) / 100) ** 2 + ((y - 50) / 50) ** 2).toBeCloseTo(1, 6);
  });
});

describe("돌린 도형과 그림", () => {
  const shape = (type: string, id = type): ExcalidrawElement => ({ id, type, x: 0, y: 0, width: 200, height: 100, angle: 0, isDeleted: false }) as unknown as ExcalidrawElement;
  const turned = (type: string, angle: number): ExcalidrawElement => ({ ...shape(type), angle }) as unknown as ExcalidrawElement;
  const near = (a: Pt | undefined, b: Pt): void => {
    expect(a?.[0] ?? NaN).toBeCloseTo(b[0], 6);
    expect(a?.[1] ?? NaN).toBeCloseTo(b[1], 6);
  };

  it("돌린 도형의 연결점은 돌린 변 가운데에 있다", () => {
    // 200×100 상자를 가운데(100, 50)를 축으로 90° 돌리면 윗변 가운데는 오른쪽에 온다
    const sites = sitesOf(turned("rectangle", Math.PI / 2));
    near(sites.find((site) => site.side === "top")?.at, [150, 50]);
    near(sites.find((site) => site.side === "right")?.at, [100, 150]);
  });

  it("돌린 도형에 붙은 선은 돌린 변에서 수직으로 나간다", () => {
    const box = turned("rectangle", Math.PI / 2);
    const data: ConnectorData = { kind: "straight", sides: ["top", null], spots: [null, null], curve: [], bends: [] };
    const arrow = { id: "a", type: "arrow", x: 0, y: 0, points: [[0, 0], [400, 50]], angle: 0, isDeleted: false } as unknown as ExcalidrawElement;
    const [start] = connectorRoute(arrow, data, box, null, 4);
    near(start, [154, 50]);
  });

  it("돌린 도형 위 자리도 돌린 변을 따른다", () => {
    const site = pickSite([turned("rectangle", Math.PI / 2)], [150, 20], 8);
    expect(site).toMatchObject({ side: "top", snapped: false });
    near(site?.at, [150, 20]);
  });

  it("넣은 그림에는 붙고, 원본·가림 그림 같은 바탕에는 붙지 않는다", () => {
    expect(isBindable(shape("image", "picture-1"))).toBe(true);
    expect(isBindable(shape("image", BASE_ID))).toBe(false);
    expect(isBindable(shape("image", `${EFFECT_OVERLAY_PREFIX}picture-1`))).toBe(false);
    expect(sitesOf(shape("image")).map(({ at }) => at)).toEqual([[100, 0], [200, 50], [100, 100], [0, 50]]);
  });
});
