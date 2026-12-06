import { describe, expect, it } from "vitest";
import { parseSearchQuery, usesTrigram } from "@shared/search/query.js";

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
  });

  it("화면 언어와 관계없이 영어 접두사(title:·body:·code:·caption:)도 받고, 모르는 접두사는 낱말로 둔다", () => {
    expect(parseSearchQuery("Title: clock").field).toBe("title");
    expect(parseSearchQuery("caption: 파형").field).toBe("captions");
    expect(parseSearchQuery("http://x").terms).toEqual([{ text: "http://x", phrase: false }]);
    expect(parseSearchQuery("설명: 클럭").field).toBeNull();
  });

  it("세 글자부터 trigram, 그보다 짧으면 LIKE", () => {
    expect(usesTrigram({ text: "타이밍", phrase: false })).toBe(true);
    expect(usesTrigram({ text: "클럭", phrase: false })).toBe(false);
  });
});
