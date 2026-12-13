import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { collectThirdPartyNotices, packageDirOf } from "../../scripts/third-party-notices";

describe("서드파티 라이선스 고지", () => {
  // 화면 빌드가 묶은 패키지 대신 몇 개를 준다
  const bundled = ["@excalidraw/excalidraw", "@radix-ui/react-popover", "react"].map((name) => join(process.cwd(), "node_modules", name));
  const { notices, missing } = collectThirdPartyNotices(process.cwd(), bundled);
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

  it("함께 설치되는 패키지는 의존성까지 담는다", () => {
    expect(names).toEqual(expect.arrayContaining(["subset-font", "harfbuzzjs", "electron-updater", "lazy-val"]));
  });

  it("node_modules 안 파일에서 패키지 폴더를 찾는다", () => {
    const root = process.cwd().replace(/\\/g, "/");
    expect(packageDirOf(`${root}/node_modules/@excalidraw/excalidraw/dist/prod/index.js`)).toBe(`${root}/node_modules/@excalidraw/excalidraw`);
    expect(packageDirOf(`${root}/src/renderer/main.tsx`)).toBeNull();
  });

  it("개발 도구는 넣지 않는다", () => {
    expect(names).not.toContain("vitest");
    expect(names).not.toContain("typescript");
  });
});
