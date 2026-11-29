import { describe, expect, it } from "vitest";
import { parseSearchQuery, usesTrigram } from "@main/search/search-query.js";

describe("검색어 해석", () => {
  it("띄어 쓴 낱말은 따로, 따옴표는 한 문구", () => {
    expect(parseSearchQuery('  WSL  "클럭   스트레칭" 설정 ')).toEqual({
      field: null,
      terms: [
        { text: "WSL", phrase: false },
        { text: "클럭 스트레칭", phrase: true },
        { text: "설정", phrase: false },
      ],
    });
  });

  it("맨 앞 제목:·본문:·코드:·캡션: 은 필드를 정한다", () => {
    expect(parseSearchQuery("제목: 클럭").field).toBe("title");
    expect(parseSearchQuery("코드:i2c_write").terms).toEqual([{ text: "i2c_write", phrase: false }]);
    expect(parseSearchQuery("캡션 : 파형").field).toBe("captions");
    expect(parseSearchQuery("본문: 클럭").field).toBe("body");
    expect(parseSearchQuery("설명: 클럭").field).toBeNull();
  });

  it("세 글자부터 trigram, 그보다 짧으면 LIKE", () => {
    expect(usesTrigram({ text: "타이밍", phrase: false })).toBe(true);
    expect(usesTrigram({ text: "클럭", phrase: false })).toBe(false);
  });
});
