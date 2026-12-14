import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { reorder as reorderWith, stacked, type OrderMove } from "../../src/renderer/image-editor/z-order.js";

const BASE_ID = "base";
const CANVAS_ID = "canvas";
const reorder = (elements: readonly ExcalidrawElement[], selected: ReadonlySet<string>, move: OrderMove): ExcalidrawElement[] => reorderWith(elements, selected, move, (item) => item.id === BASE_ID || item.id === CANVAS_ID);

const element = (id: string, extra: Record<string, unknown> = {}): ExcalidrawElement => ({ id, isDeleted: false, groupIds: [], ...extra }) as unknown as ExcalidrawElement;
const scene = [element(BASE_ID), element(CANVAS_ID), element("a"), element("b"), element("b-text", { containerId: "b" }), element("c"), element("d")];
const ids = (elements: readonly ExcalidrawElement[]): string[] => elements.map((item) => item.id);

describe("앞뒤 순서", () => {
  it("맨 앞·맨 뒤로 보내도 바탕은 맨 아래에 남고, 도형 안 글은 도형을 따라간다", () => {
    expect(ids(reorder(scene, new Set(["b"]), "front"))).toEqual([BASE_ID, CANVAS_ID, "a", "c", "d", "b", "b-text"]);
    expect(ids(reorder(scene, new Set(["c"]), "back"))).toEqual([BASE_ID, CANVAS_ID, "c", "a", "b", "b-text", "d"]);
  });

  it("앞으로·뒤로는 한 칸씩 옮기고, 끝에 닿으면 그대로다", () => {
    expect(ids(reorder(scene, new Set(["a"]), "forward"))).toEqual([BASE_ID, CANVAS_ID, "b", "b-text", "a", "c", "d"]);
    expect(ids(reorder(scene, new Set(["b"]), "backward"))).toEqual([BASE_ID, CANVAS_ID, "b", "b-text", "a", "c", "d"]);
    expect(ids(reorder(scene, new Set(["d"]), "forward"))).toEqual(ids(scene));
    expect(ids(reorder(scene, new Set(["a"]), "backward"))).toEqual(ids(scene));
  });

  it("여럿을 고르면 서로의 순서를 지킨 채 함께 옮긴다", () => {
    expect(ids(reorder(scene, new Set(["a", "c"]), "forward"))).toEqual([BASE_ID, CANVAS_ID, "b", "b-text", "a", "d", "c"]);
    expect(ids(reorder(scene, new Set(["c", "d"]), "front"))).toEqual(ids(scene));
  });
});

describe("묶음의 앞뒤 순서(PPT)", () => {
  const isFloor = (item: ExcalidrawElement): boolean => item.id === BASE_ID || item.id === CANVAS_ID;
  // a 와 c 를 묶었다(사이에 b). d 는 맨 위
  const grouped = [element(BASE_ID), element(CANVAS_ID), element("a", { groupIds: ["g"] }), element("b"), element("c", { groupIds: ["g"] }), element("d")];

  it("묶으면 아래 있던 개체가 맨 위 개체 자리로 올라와 붙는다", () => {
    expect(ids(stacked(grouped, isFloor))).toEqual([BASE_ID, CANVAS_ID, "b", "a", "c", "d"]);
  });

  it("묶음은 한 칸으로 움직이고, 안의 하나만 골라도 묶음째 움직인다", () => {
    const together = stacked(grouped, isFloor);
    expect(ids(reorder(together, new Set(["a"]), "forward"))).toEqual([BASE_ID, CANVAS_ID, "b", "d", "a", "c"]);
    expect(ids(reorder(together, new Set(["d"]), "backward"))).toEqual([BASE_ID, CANVAS_ID, "b", "d", "a", "c"]);
    expect(ids(reorder(together, new Set(["c"]), "back"))).toEqual([BASE_ID, CANVAS_ID, "a", "c", "b", "d"]);
  });

  it("번호(동그라미+숫자)도 한 덩이라 다른 개체가 한 번에 건너뛴다", () => {
    const withCounter = [element(BASE_ID), element("x"), element("circle", { groupIds: ["n"] }), element("digit", { groupIds: ["n"] })];
    expect(ids(reorder(withCounter, new Set(["x"]), "forward"))).toEqual([BASE_ID, "circle", "digit", "x"]);
  });

  it("지운 개체는 묶음의 자리를 정하지 않는다", () => {
    const withDeleted = [element(BASE_ID), element("a", { groupIds: ["g"] }), element("b"), element("gone", { groupIds: ["g"], isDeleted: true })];
    expect(ids(stacked(withDeleted, isFloor))).toEqual([BASE_ID, "a", "gone", "b"]);
  });
});
