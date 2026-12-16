import { describe, expect, it } from "vitest";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { changedObjects } from "../../src/renderer/image-editor/object-changes.js";

const element = (id: string, extra: Record<string, unknown> = {}): ExcalidrawElement =>
  ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, groupIds: [], strokeColor: "#e03131", containerId: null, ...extra }) as unknown as ExcalidrawElement;

function compare(older: ExcalidrawElement[], newer: ExcalidrawElement[]): { older: string[][]; newer: string[][] } {
  const changes = changedObjects(older, newer);
  const ids = (objects: typeof changes.older): string[][] => objects.map((object) => object.map((member) => member.id));
  return { older: ids(changes.older), newer: ids(changes.newer) };
}

describe("두 장면에서 바뀐 개체", () => {
  it("지운 것은 옛 쪽에, 더한 것은 새 쪽에, 고치거나 옮긴 것은 양쪽에 둔다", () => {
    const older = [element("same"), element("gone", { x: 50 }), element("moved"), element("recolored")];
    const newer = [element("same"), element("moved", { x: 30 }), element("recolored", { strokeColor: "#1971c2" }), element("added", { x: 90 })];
    expect(compare(older, newer)).toEqual({ older: [["gone"], ["moved"], ["recolored"]], newer: [["moved"], ["recolored"], ["added"]] });
  });

  it("보이지 않는 값과 소수점 차이, 같은 모양을 새 ID 로 다시 만든 것은 바뀐 것이 아니다", () => {
    const older = [element("a", { version: 1, boundElements: null, x: 1.00001 }), element("b", { x: 5 })];
    const newer = [element("a", { version: 9, boundElements: [{ id: "x" }], x: 1 }), element("c", { x: 5 })];
    expect(compare(older, newer)).toEqual({ older: [], newer: [] });
  });

  it("똑같은 것을 하나 더 복사하면 더한 하나만 바뀐 것이다", () => {
    expect(compare([element("a")], [element("a"), element("copy")])).toEqual({ older: [], newer: [["copy"]] });
  });

  it("도형 안 글만 바뀌면 글만, 도형도 바뀌면 도형 하나로 둔다. 번호는 동그라미와 숫자를 함께 둔다", () => {
    const label = (text: string) => element("label", { type: "text", containerId: "box", text });
    expect(compare([element("box"), label("앞")], [element("box"), label("뒤")])).toEqual({ older: [["label"]], newer: [["label"]] });
    expect(compare([element("box"), label("앞")], [element("box", { width: 20 }), label("뒤")])).toEqual({ older: [["box"]], newer: [["box"]] });
    const counter = (text: string) => [element("circle", { groupIds: ["n"], customData: { devnote: "counter" } }), element("digit", { type: "text", text, groupIds: ["n"], customData: { devnote: "counter" } })];
    expect(compare(counter("1"), counter("2"))).toEqual({ older: [["circle", "digit"]], newer: [["circle", "digit"]] });
  });
});
