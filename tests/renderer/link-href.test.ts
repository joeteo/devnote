import { describe, expect, it } from "vitest";
import { isAllowedLinkHref, linkHrefFromInput } from "../../src/renderer/editor/link-href.js";

describe("링크 주소", () => {
  it("저장 형식이 받는 주소만 링크로 둔다", () => {
    expect(isAllowedLinkHref("note://n_0123456789ab")).toBe(true);
    expect(isAllowedLinkHref("note://n_xyz")).toBe(false);
    expect(isAllowedLinkHref("https://a.com")).toBe(true);
    expect(isAllowedLinkHref("mailto:a@b.co")).toBe(true);
    expect(isAllowedLinkHref("javascript:alert(1)")).toBe(false);
    expect(isAllowedLinkHref("file:///c:/x")).toBe(false);
  });

  it("친 글자가 주소면 링크 주소로 바꾸고, 아니면 null(노트 검색어)", () => {
    expect(linkHrefFromInput("https://a.com/x")).toBe("https://a.com/x");
    expect(linkHrefFromInput("github.com/foo")).toBe("https://github.com/foo");
    expect(linkHrefFromInput("me@example.com")).toBe("mailto:me@example.com");
    expect(linkHrefFromInput("Docker 설치")).toBeNull();
    expect(linkHrefFromInput("WSL2")).toBeNull();
  });
});
