import { describe, expect, it } from "vitest";
import { collectThirdPartyNotices } from "../../build/third-party-notices";

describe("서드파티 라이선스 고지", () => {
  const { notices, missing } = collectThirdPartyNotices(process.cwd());
  const names = notices.entries.map((entry) => entry.name);

  it("앱에 들어가는 패키지는 모두 전문이 있다", () => {
    expect(missing).toEqual([]);
  });

  it("패키지 안에 전문이 없는 것은 licenses/ 의 글로 채운다", () => {
    const excalidraw = notices.entries.find((entry) => entry.name === "@excalidraw/excalidraw");
    expect(notices.texts[excalidraw?.text ?? -1]).toContain("Excalidraw");
    expect(names).toContain("@radix-ui/react-popover");
    expect(names).toContain("pretendard");
  });

  it("npm 밖에서 들어가는 Electron 과 이미지 편집기 글꼴도 담는다", () => {
    expect(names).toEqual(expect.arrayContaining(["Electron", "Excalifont", "Virgil", "Nunito", "Comic Shanns"]));
  });

  it("같은 전문은 한 번만 담는다", () => {
    expect(new Set(notices.texts).size).toBe(notices.texts.length);
    expect(notices.texts.length).toBeLessThan(notices.entries.length);
  });

  it("개발 도구는 넣지 않는다", () => {
    expect(names).not.toContain("vitest");
    expect(names).not.toContain("typescript");
  });
});
