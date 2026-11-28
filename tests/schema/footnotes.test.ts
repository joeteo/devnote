import { describe, expect, it } from "vitest";
import { normalizeDocument } from "@shared/schema/index.js";
import { documentWith } from "./fixtures.js";

function normalizeOrThrow(html: string): string {
  const result = normalizeDocument(html);
  if (!result.ok) {
    throw new Error(`정규화 실패: ${JSON.stringify(result.violations, null, 2)}`);
  }
  return result.html;
}

function referenceNumbersOf(html: string): readonly string[] {
  return [...html.matchAll(/<sup data-fn="(\d+)">(\d+)<\/sup>/g)].map((match) => {
    const attribute = match[1] ?? "";
    const text = match[2] ?? "";
    expect(text, "sup 의 표시 번호가 data-fn 과 다르다").toBe(attribute);
    return attribute;
  });
}

function footnoteItemsOf(html: string): readonly { id: string; text: string }[] {
  return [...html.matchAll(/<li id="(fn-\d+)">([^<]*)<\/li>/g)].map((match) => ({
    id: match[1] ?? "",
    text: match[2] ?? "",
  }));
}

describe("각주 번호 재부여", () => {
  it("순서가 맞는 문서는 그대로 둔다", () => {
    const html = documentWith(
      '<p>가<sup data-fn="1">1</sup> 나<sup data-fn="2">2</sup></p>' +
        '<section data-footnotes><ol><li id="fn-1">첫째</li><li id="fn-2">둘째</li></ol></section>',
    );
    const output = normalizeOrThrow(html);
    expect(referenceNumbersOf(output)).toEqual(["1", "2"]);
    expect(footnoteItemsOf(output)).toEqual([
      { id: "fn-1", text: "첫째" },
      { id: "fn-2", text: "둘째" },
    ]);
  });

  it("중간에 끼운 각주의 번호를 문서 순서로 다시 매긴다", () => {
    // 편집기가 새 각주에 3번을 부여한 뒤 문서 맨 앞에 끼운 상태
    const html = documentWith(
      '<p>새로<sup data-fn="3">3</sup> 가<sup data-fn="1">1</sup> 나<sup data-fn="2">2</sup></p>' +
        '<section data-footnotes><ol>' +
        '<li id="fn-1">첫째</li><li id="fn-2">둘째</li><li id="fn-3">새 각주</li>' +
        "</ol></section>",
    );
    const output = normalizeOrThrow(html);

    expect(referenceNumbersOf(output)).toEqual(["1", "2", "3"]);
    expect(footnoteItemsOf(output)).toEqual([
      { id: "fn-1", text: "새 각주" },
      { id: "fn-2", text: "첫째" },
      { id: "fn-3", text: "둘째" },
    ]);
  });

  it("뒤섞인 번호를 문서 순서로 정렬한다", () => {
    const html = documentWith(
      '<p>가<sup data-fn="7">7</sup></p><p>나<sup data-fn="2">2</sup></p>' +
        '<section data-footnotes><ol><li id="fn-2">둘</li><li id="fn-7">일곱</li></ol></section>',
    );
    const output = normalizeOrThrow(html);
    expect(referenceNumbersOf(output)).toEqual(["1", "2"]);
    expect(footnoteItemsOf(output)).toEqual([
      { id: "fn-1", text: "일곱" },
      { id: "fn-2", text: "둘" },
    ]);
  });

  it("중첩된 요소 안의 참조도 문서 순서로 잡는다", () => {
    const html = documentWith(
      '<ul><li>항목<sup data-fn="2">2</sup></li></ul><p>본문<sup data-fn="1">1</sup></p>' +
        '<section data-footnotes><ol><li id="fn-1">하나</li><li id="fn-2">둘</li></ol></section>',
    );
    const output = normalizeOrThrow(html);
    expect(referenceNumbersOf(output)).toEqual(["1", "2"]);
    expect(footnoteItemsOf(output)).toEqual([
      { id: "fn-1", text: "둘" },
      { id: "fn-2", text: "하나" },
    ]);
  });

  it("재부여 결과를 다시 정규화해도 바뀌지 않는다", () => {
    const html = documentWith(
      '<p>새로<sup data-fn="3">3</sup> 가<sup data-fn="1">1</sup></p>' +
        '<section data-footnotes><ol><li id="fn-1">첫째</li><li id="fn-3">새 각주</li></ol></section>',
    );
    const once = normalizeOrThrow(html);
    expect(normalizeOrThrow(once)).toBe(once);
  });

  it("각주가 없는 문서는 영향을 받지 않는다", () => {
    const output = normalizeOrThrow(documentWith("<p>각주 없음</p>"));
    expect(output).not.toContain("data-fn");
    expect(output).not.toContain("data-footnotes");
  });
});
