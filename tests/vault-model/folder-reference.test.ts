import { describe, expect, it } from "vitest";
import { folderReference, stripFolderTag } from "../../src/shared/vault-model/index.js";

describe("폴더 경로 꼬리표", () => {
  it("화면 언어로 붙인다. 맨 위 폴더는 이름만이다", () => {
    expect(folderReference("개발/Docker", "ko")).toBe("개발/Docker (DevNote 폴더)");
    expect(folderReference("Docker", "en")).toBe("Docker (DevNote folder)");
  });

  it("언어와 상관없이 떼고, 없으면 그대로 둔다", () => {
    expect(stripFolderTag("개발/Docker (DevNote 폴더)")).toBe("개발/Docker");
    expect(stripFolderTag("  Docker (DevNote folder) ")).toBe("Docker");
    expect(stripFolderTag("개발/Docker")).toBe("개발/Docker");
    expect(stripFolderTag("메모 (2024)")).toBe("메모 (2024)");
  });
});
