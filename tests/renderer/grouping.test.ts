import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { describe, expect, it } from "vitest";
import { groupedIds, groupingOf, objectCount, ungroupedIds } from "../../src/renderer/image-editor/grouping.js";

const element = (id: string, groupIds: string[] = [], extra: Record<string, unknown> = {}): ExcalidrawElement => ({ id, type: "rectangle", groupIds, ...extra }) as unknown as ExcalidrawElement;
const counter = (id: string, groupIds: string[]): ExcalidrawElement => element(id, groupIds, { customData: { devnote: "counter" } });

describe("묶기·풀기", () => {
  it("덩어리가 둘 이상이어야 묶고, 사용자 묶음이 있어야 푼다", () => {
    expect(groupingOf([element("a")])).toEqual({ canGroup: false, canUngroup: false });
    expect(groupingOf([element("a"), element("b")])).toEqual({ canGroup: true, canUngroup: false });
    expect(groupingOf([element("a", ["g"]), element("b", ["g"])])).toEqual({ canGroup: false, canUngroup: true });
    // 번호의 동그라미와 숫자는 한 덩어리이고 풀 묶음이 아니다
    expect(groupingOf([counter("c1", ["n"]), counter("c2", ["n"])])).toEqual({ canGroup: false, canUngroup: false });
  });

  it("개체 수는 번호 하나를 하나로 센다", () => {
    expect(objectCount([])).toBe(0);
    expect(objectCount([counter("c1", ["n"]), counter("c2", ["n"])])).toBe(1);
    expect(objectCount([counter("c1", ["n", "g"]), counter("c2", ["n", "g"]), counter("d1", ["m", "g"]), counter("d2", ["m", "g"]), element("box", ["g"])])).toBe(3);
  });

  it("묶으면 고른 것과 도형 안 글에 새 묶음을 바깥으로 더한다", () => {
    const elements = [counter("c1", ["n"]), counter("c2", ["n"]), element("box"), element("label", [], { type: "text", containerId: "box" }), element("other")];
    const changes = groupedIds(elements, new Set(["c1", "c2", "box"]), "g");
    expect(Object.fromEntries(changes)).toEqual({ c1: ["n", "g"], c2: ["n", "g"], box: ["g"], label: ["g"] });
  });

  it("풀면 바깥 한 겹만 풀고 번호 묶음은 남긴다", () => {
    const elements = [counter("c1", ["n", "g"]), counter("c2", ["n", "g"]), element("box", ["inner", "g"]), element("loose")];
    const changes = ungroupedIds(elements, new Set(["c1"]));
    expect(Object.fromEntries(changes)).toEqual({ c1: ["n"], c2: ["n"], box: ["inner"] });
  });
});
