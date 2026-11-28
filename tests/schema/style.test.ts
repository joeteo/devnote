import { describe, expect, it } from "vitest";
import { normalizeStyleAttribute, parseStyleAttribute } from "@shared/schema/index.js";

describe("스타일 파싱", () => {
  it("허용된 네 속성만 받는다", () => {
    const result = parseStyleAttribute(
      "color: red; background-color: #eee; font-size: 14px; font-family: D2Coding",
    );
    expect([...result.declarations.keys()]).toEqual([
      "color",
      "background-color",
      "font-size",
      "font-family",
    ]);
    expect(result.disallowedProperties).toEqual([]);
  });

  it("허용되지 않은 속성을 보고한다", () => {
    const result = parseStyleAttribute("position: absolute; color: red; z-index: 9");
    expect(result.disallowedProperties).toEqual(["position", "z-index"]);
    expect([...result.declarations.keys()]).toEqual(["color"]);
  });

  it("url() 과 javascript: 를 거부한다", () => {
    expect(parseStyleAttribute("background-color: url(http://x)").invalidValues).toHaveLength(1);
    expect(parseStyleAttribute("color: javascript:alert(1)").invalidValues).toHaveLength(1);
  });

  it("속성명 대소문자를 정규화한다", () => {
    expect([...parseStyleAttribute("COLOR: red").declarations.keys()]).toEqual(["color"]);
  });
});

describe("스타일 정규화", () => {
  it("화이트리스트 순서로 재배열한다", () => {
    expect(normalizeStyleAttribute("font-size: 14px; color: red")).toBe(
      "color: red; font-size: 14px",
    );
  });

  it("간격을 고정한다", () => {
    expect(normalizeStyleAttribute("color:red;font-size:14px;")).toBe(
      "color: red; font-size: 14px",
    );
  });

  it("멱등이다", () => {
    const once = normalizeStyleAttribute("font-family:D2Coding;color:#c00");
    expect(normalizeStyleAttribute(once)).toBe(once);
  });

  it("허용되지 않은 속성을 떨어낸다", () => {
    expect(normalizeStyleAttribute("position: absolute; color: red")).toBe("color: red");
  });
});
