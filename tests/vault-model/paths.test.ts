import { describe, expect, it } from "vitest";
import {
  imageSourceOf,
  isContainedPath,
  splitCategoryPath,
  toSafeCategoryPath,
  toSafeSegment,
} from "@shared/vault-model/index.js";

describe("폴더명 정규화", () => {
  it("한글을 그대로 둔다", () => {
    expect(toSafeSegment("개발환경")).toBe("개발환경");
  });

  it("공백을 하이픈으로 바꾼다", () => {
    expect(toSafeSegment("개발환경 구축")).toBe("개발환경-구축");
  });

  it("금지 문자를 하이픈으로 바꾼다", () => {
    expect(toSafeSegment("I2C: 클럭/스트레칭?")).toBe("I2C-클럭-스트레칭");
  });

  it("연속된 하이픈을 하나로 줄인다", () => {
    expect(toSafeSegment("a // b")).toBe("a-b");
  });

  it("앞뒤의 점·공백·하이픈을 떼어낸다", () => {
    expect(toSafeSegment("  ..제목.. ")).toBe("제목");
  });

  it("윈도 예약어를 피한다", () => {
    expect(toSafeSegment("CON")).toBe("_CON");
    expect(toSafeSegment("com1")).toBe("_com1");
    expect(toSafeSegment("nul")).toBe("_nul");
  });

  it("예약어를 포함하기만 하면 바꾸지 않는다", () => {
    expect(toSafeSegment("console")).toBe("console");
  });

  it("빈 결과는 대체 이름을 쓴다", () => {
    expect(toSafeSegment("///")).toBe("untitled");
    expect(toSafeSegment("   ")).toBe("untitled");
  });

  it("길이를 제한한다", () => {
    expect(toSafeSegment("가".repeat(200)).length).toBe(80);
  });

  it("제어문자를 제거한다", () => {
    expect(toSafeSegment("a\u0000b\u001fc")).toBe("abc");
  });

  it("멱등이다", () => {
    const names = ["개발환경 구축", "I2C: 클럭/스트레칭?", "CON", "///", "가".repeat(200)];
    for (const name of names) {
      const once = toSafeSegment(name);
      expect(toSafeSegment(once), `멱등하지 않다: ${name}`).toBe(once);
    }
  });
});

describe("이미지 src", () => {
  it("노트 깊이만큼 올라가 assets 로 내려간다", () => {
    expect(imageSourceOf("", "img_0123456789ab")).toBe("../assets/img_0123456789ab/composite.png");
    expect(imageSourceOf("a/b", "img_0123456789ab")).toBe("../../../assets/img_0123456789ab/composite.png");
  });
});

describe("카테고리 경로", () => {
  it("표시명 배열을 경로로 바꾼다", () => {
    expect(toSafeCategoryPath(["개발환경 구축", "심화 과정"])).toBe(
      "개발환경-구축/심화-과정",
    );
  });

  it("빈 세그먼트를 버린다", () => {
    expect(splitCategoryPath("/a//b/")).toEqual(["a", "b"]);
  });

  it("상위로 올라가는 경로를 막는다", () => {
    expect(isContainedPath("a/b")).toBe(true);
    expect(isContainedPath("")).toBe(true);
    expect(isContainedPath("../a")).toBe(false);
    expect(isContainedPath("a/../../b")).toBe(false);
    expect(isContainedPath("a/./b")).toBe(false);
  });
});
