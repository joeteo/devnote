import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { objectItems } from "../../src/renderer/image-editor/object-list.js";

const element = (id: string, extra: Record<string, unknown> = {}): ExcalidrawElement =>
  ({ id, type: "rectangle", isDeleted: false, groupIds: [], backgroundColor: "transparent", strokeColor: "#e03131", containerId: null, ...extra }) as unknown as ExcalidrawElement;
const noFloor = (): boolean => false;

describe("개체 목록의 묶음", () => {
  it("묶음은 맨 위 개체 자리에 한 줄로 보이고, 누르면 안의 개체를 모두 고른다", () => {
    const items = objectItems([element("b"), element("a", { groupIds: ["g"] }), element("c", { groupIds: ["g"] }), element("d")], noFloor);
    expect(items.map((item) => [item.id, item.kind, item.parts])).toEqual([
      ["d", "rect", 1],
      ["c", "group", 2],
      ["b", "rect", 1],
    ]);
    expect(items[1]?.pickIds).toEqual(["a", "c"]);
  });

  it("도형 안 글은 묶음째 옮기되 고르지는 않고, 번호는 동그라미와 숫자를 함께 고른다", () => {
    const counter = { customData: { devnote: "counter" } };
    const items = objectItems(
      [
        element("a", { groupIds: ["g"] }),
        element("a-text", { type: "text", containerId: "a", originalText: "핀", groupIds: ["g"] }),
        element("circle", { ...counter, type: "ellipse", groupIds: ["n", "g"] }),
        element("digit", { ...counter, type: "text", originalText: "1", groupIds: ["n", "g"] }),
      ],
      noFloor,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("group");
    expect(items[0]?.parts).toBe(2);
    expect(items[0]?.memberIds).toEqual(["a", "a-text", "circle", "digit"]);
    expect(items[0]?.pickIds).toEqual(["a", "circle", "digit"]);
  });
});
