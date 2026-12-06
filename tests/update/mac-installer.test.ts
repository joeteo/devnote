import { describe, expect, it } from "vitest";
import { macInstallerName, macInstallerUrl } from "@main/update/mac-installer.js";

describe("macOS 설치 파일", () => {
  it("이 Mac 의 칩에 맞는 dmg 를 릴리스에서 고른다", () => {
    expect(macInstallerName("0.1.3", "arm64")).toBe("DevNote-0.1.3-macos-arm64.dmg");
    expect(macInstallerName("0.1.3", "x64")).toBe("DevNote-0.1.3-macos-x64.dmg");
    expect(macInstallerUrl("0.1.3", "arm64")).toBe("https://github.com/joeteo/devnote/releases/download/v0.1.3/DevNote-0.1.3-macos-arm64.dmg");
  });
});
