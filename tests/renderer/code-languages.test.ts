import { describe, expect, it } from "vitest";
import { resolveCodeLanguage } from "../../src/renderer/editor/code-languages.js";

describe("코드 언어 이름", () => {
  it("흔한 다른 이름을 목록 이름으로", () => {
    expect(resolveCodeLanguage("js")).toBe("javascript");
    expect(resolveCodeLanguage("SH")).toBe("bash");
    expect(resolveCodeLanguage("c++")).toBe("cpp");
  });

  it("목록에 없어도 저장할 수 있는 이름은 그대로, 아니면 일반 텍스트", () => {
    expect(resolveCodeLanguage("zig")).toBe("zig");
    expect(resolveCodeLanguage("")).toBe("text");
    expect(resolveCodeLanguage("이상한 이름")).toBe("text");
  });
});
