import { describe, expect, it } from "vitest";
import { BLOCK_CATALOG, filterCatalog } from "../../src/renderer/editor/block-catalog.js";

const ids = (query: string) => filterCatalog(BLOCK_CATALOG, query).map((item) => item.id);

describe("블록 목록 거르기", () => {
  it("검색어가 없으면 전부", () => {
    expect(ids("")).toEqual(BLOCK_CATALOG.map((item) => item.id));
  });

  it("한국어 이름과 영어 낱말로 찾는다", () => {
    expect(ids("인용")).toEqual(["quote"]);
    expect(ids("HR")).toEqual(["divider"]);
    expect(ids("경고")).toEqual(["callout"]);
    expect(ids("table")).toEqual(["table"]);
  });

  it("맞는 것이 없으면 빈 목록", () => {
    expect(ids("없는블록")).toEqual([]);
  });
});
