import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { reorder as reorderWith, type OrderMove } from "../../src/renderer/image-editor/z-order.js";

const BASE_ID = "base";
const CANVAS_ID = "canvas";
const reorder = (elements: readonly ExcalidrawElement[], selected: ReadonlySet<string>, move: OrderMove): ExcalidrawElement[] => reorderWith(elements, selected, move, (item) => item.id === BASE_ID || item.id === CANVAS_ID);

const element = (id: string, extra: Record<string, unknown> = {}): ExcalidrawElement => ({ id, isDeleted: false, ...extra }) as unknown as ExcalidrawElement;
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
