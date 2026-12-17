import { describe, expect, it } from "vitest";
import { setActiveLocale } from "../../src/shared/i18n/index.js";
import { blockCatalog, filterCatalog } from "../../src/renderer/editor/block-catalog.js";

const ids = (query: string) => filterCatalog(blockCatalog(), query).map((item) => item.id);

describe("블록 목록 거르기", () => {
  it("검색어가 없으면 전부", () => {
    expect(ids("")).toEqual(blockCatalog().map((item) => item.id));
  });

  it("한국어 이름과 영어 낱말로 찾는다", () => {
    expect(ids("인용")).toEqual(["quote"]);
    expect(ids("HR")).toEqual(["divider"]);
    expect(ids("경고")).toEqual(["callout"]);
    expect(ids("table")).toEqual(["table"]);
    expect(ids("메모리 맵")).toEqual(["diagram"]);
  });

  it("맞는 것이 없으면 빈 목록", () => {
    expect(ids("없는블록")).toEqual([]);
  });

  it("한국어 화면에서는 한영 전환 없이 친 글쇠도 한글로 읽어 찾는다", () => {
    expect(ids("zhemqmffhr")).toEqual(["code"]);
    expect(ids("zhemq")).toEqual(["code"]);
    expect(ids("vy")).toContain("table");
    setActiveLocale("en");
    try {
      expect(ids("zhemqmffhr")).toEqual([]);
    } finally {
      setActiveLocale("ko");
    }
  });

  it("영어 화면에서는 영어 이름과 별칭으로 찾는다", () => {
    setActiveLocale("en");
    try {
      expect(blockCatalog().find((item) => item.id === "code")?.name).toBe("Code block");
      expect(ids("warning")).toEqual(["callout"]);
      expect(ids("screenshot")).toEqual(["image"]);
      expect(ids("경고")).toEqual([]);
    } finally {
      setActiveLocale("ko");
    }
  });
});
