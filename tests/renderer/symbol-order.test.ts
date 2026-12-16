import { describe, expect, it } from "vitest";
import { DEFAULT_SYMBOLS, normalizeAppSettings, symbolsFromInput } from "@shared/app-settings.js";
import { dropIndexAt, movedSymbol } from "../../src/renderer/editor/symbol-order.js";

describe("내 기호", () => {
  it("띄어 쓴 것은 따로, 붙여 쓴 것은 하나로 나누고 겹친 것과 너무 긴 글은 뺀다", () => {
    expect(symbolsFromInput("  π φ  kΩ π\n√ 이것은기호가아니라아주긴글입니다 ")).toEqual(["π", "φ", "kΩ", "√"]);
    expect(symbolsFromInput("   ")).toEqual([]);
  });

  it("설정에 없으면 기본 기호, 모두 지웠으면 빈 목록 그대로다", () => {
    expect(normalizeAppSettings({}).symbols).toEqual(DEFAULT_SYMBOLS);
    expect(normalizeAppSettings({ symbols: [] }).symbols).toEqual([]);
    expect(normalizeAppSettings({ symbols: ["→", 3, "→", "°"] }).symbols).toEqual(["→", "°"]);
  });

  it("앞뒤로 옮기고, 제자리면 같은 목록을 돌려준다", () => {
    const list = ["a", "b", "c", "d"];
    expect(movedSymbol(list, 0, 3)).toEqual(["b", "c", "a", "d"]);
    expect(movedSymbol(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(movedSymbol(list, 1, 4)).toEqual(["a", "c", "d", "b"]);
    expect(movedSymbol(list, 1, 1)).toBe(list);
    expect(movedSymbol(list, 1, 2)).toBe(list);
  });

  it("두 줄에서 포인터가 든 줄의 칸 사이를 놓을 자리로 찾는다", () => {
    const cell = (left: number, top: number) => ({ left, right: left + 30, top, bottom: top + 30 });
    const cells = [cell(0, 0), cell(30, 0), cell(0, 30)];
    expect(dropIndexAt(cells, 5, 10)).toBe(0);
    expect(dropIndexAt(cells, 59, 10)).toBe(2);
    expect(dropIndexAt(cells, 5, 40)).toBe(2);
    expect(dropIndexAt(cells, 200, 40)).toBe(3);
  });
});
