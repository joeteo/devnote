import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, pruneSelection, selectMany, selectOnly, toggleKey } from "../../src/renderer/tree/selection.js";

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

  it("다시 읽은 트리에 없는 항목을 뺀다", () => {
    const selection = pruneSelection(selectMany(["a", "b"]), (key) => key === "a");
    expect([...selection.keys]).toEqual(["a"]);
    expect(selection.focus).toBeNull();
  });

  it("빠진 것이 없으면 같은 객체를 돌려준다", () => {
    const selection = selectMany(["a"]);
    expect(pruneSelection(selection, () => true)).toBe(selection);
  });
});
