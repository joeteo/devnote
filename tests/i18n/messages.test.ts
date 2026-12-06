import { afterEach, describe, expect, it } from "vitest";
import { compareText, defineMessages, formatDate, matchLocale, setActiveLocale } from "../../src/shared/i18n/index.js";

afterEach(() => setActiveLocale("ko"));

describe("메시지 묶음", () => {
  const book = defineMessages({
    en: { save: "Save", notes: (count: number) => (count === 1 ? "1 note" : `${count} notes`) },
    ko: { save: "저장", notes: (count: number) => `노트 ${count}개` },
  });

  it("지금 언어의 문구를 돌려준다", () => {
    setActiveLocale("en");
    expect(book().save).toBe("Save");
    expect(book().notes(2)).toBe("2 notes");
    setActiveLocale("ko");
    expect(book().notes(2)).toBe("노트 2개");
    expect(book.in("en").save).toBe("Save");
  });
});

describe("언어 고르기", () => {
  it("OS 언어 태그에서 지원 언어를 찾고, 없으면 영어", () => {
    expect(matchLocale(["ko-KR", "en-US"])).toBe("ko");
    expect(matchLocale(["ja-JP", "en-GB"])).toBe("en");
    expect(matchLocale(["fr-FR"])).toBe("en");
    expect(matchLocale([])).toBe("en");
  });
});

describe("형식", () => {
  it("이름은 숫자 크기대로 정렬한다", () => {
    setActiveLocale("en");
    expect(["Note 10", "note 2", "Note 1"].sort(compareText)).toEqual(["Note 1", "note 2", "Note 10"]);
  });

  it("날짜는 화면 언어 모양이다", () => {
    const date = new Date(2026, 11, 2);
    setActiveLocale("en");
    expect(formatDate(date)).toBe("Dec 2");
    setActiveLocale("ko");
    expect(formatDate(date)).toBe("12월 2일");
  });
});
