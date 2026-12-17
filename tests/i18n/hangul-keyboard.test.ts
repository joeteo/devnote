import { describe, expect, it } from "vitest";
import { hangulToKeys } from "../../src/shared/i18n/hangul-keyboard.js";

describe("hangulToKeys", () => {
  it("한글을 두벌식 글쇠로 바꾼다", () => {
    expect(hangulToKeys("코드블록")).toBe("zhemqmffhr");
    expect(hangulToKeys("수식")).toBe("tntlr");
    expect(hangulToKeys("광역")).toBe("rhkddur");
  });

  it("겹모음·겹받침·된소리는 누르는 글쇠대로 쓴다", () => {
    expect(hangulToKeys("읽기")).toBe("dlfrrl");
    expect(hangulToKeys("뭐")).toBe("anj");
    expect(hangulToKeys("빠")).toBe("Qk");
  });

  it("한글이 아닌 글자는 그대로 둔다", () => {
    expect(hangulToKeys("표 code")).toBe("vy code");
  });
});
