import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, pickedPair, pruneSelection, selectMany, selectOnly, selectRange, toggleKey } from "../../src/renderer/tree/selection.js";

describe("트리 선택", () => {
  it("일반 클릭은 하나만 남긴다", () => {
    const selection = selectOnly("a");
    expect([...selection.keys]).toEqual(["a"]);
    expect(selection.focus).toBe("a");
  });

  it("Ctrl+클릭은 더하고 초점을 옮긴다", () => {
    const selection = toggleKey(selectOnly("a"), "b");
    expect([...selection.keys]).toEqual(["a", "b"]);
    expect(selection.focus).toBe("b");
  });

  it("초점인 항목을 빼면 남은 것 중 마지막으로 초점이 간다", () => {
    const selection = toggleKey(selectMany(["a", "b", "c"]), "c");
    expect([...selection.keys]).toEqual(["a", "b"]);
    expect(selection.focus).toBe("b");
  });

  it("초점이 아닌 항목을 빼면 초점은 그대로다", () => {
    expect(toggleKey(selectMany(["a", "b"]), "a").focus).toBe("b");
  });

  it("마지막 하나를 빼면 비고 초점도 없다", () => {
    expect(toggleKey(selectOnly("a"), "a")).toEqual(EMPTY_SELECTION);
  });

  it("Shift: 시작점부터 누른 곳까지 보이는 순서대로 고르고, 시작점은 그대로다", () => {
    const rows = ["a", "b", "c", "d", "e"];
    const down = selectRange(selectOnly("b"), rows, "d");
    expect([...down.keys]).toEqual(["b", "c", "d"]);
    expect(down.focus).toBe("d");
    // 같은 시작점에서 반대쪽으로 다시 Shift+클릭하면 범위가 바뀐다
    const up = selectRange(down, rows, "a");
    expect([...up.keys]).toEqual(["a", "b"]);
    expect(up.anchor).toBe("b");
  });

  it("Ctrl+Shift 는 고른 것에 범위를 더하고, Ctrl+클릭한 곳이 다음 시작점이다", () => {
    const rows = ["a", "b", "c", "d", "e"];
    const picked = toggleKey(selectOnly("a"), "d");
    expect(picked.anchor).toBe("d");
    expect([...selectRange(picked, rows, "e", true).keys]).toEqual(["a", "d", "e"]);
  });

  it("다시 읽은 트리에 없는 항목을 뺀다", () => {
    const selection = pruneSelection(selectMany(["a", "b"]), (key) => key === "a");
    expect([...selection.keys]).toEqual(["a"]);
    expect(selection.focus).toBeNull();
  });

  it("빠진 것이 없으면 같은 객체를 돌려준다", () => {
    const selection = selectMany(["a"]);
    expect(pruneSelection(selection, () => true)).toBe(selection);
  });

  it("둘을 고르면 고른 차례로 [먼저, 나중]: Ctrl+클릭과 Shift 범위 모두 마지막으로 누른 것이 나중", () => {
    expect(pickedPair(toggleKey(selectOnly("b"), "a"))).toEqual(["b", "a"]);
    // Shift 범위는 keys 가 트리 순서(a, b)지만 누른 것은 a 다
    expect(pickedPair(selectRange(selectOnly("b"), ["a", "b", "c"], "a"))).toEqual(["b", "a"]);
    expect(pickedPair(selectOnly("a"))).toBeNull();
    expect(pickedPair(selectMany(["a", "b", "c"]))).toBeNull();
  });
});
