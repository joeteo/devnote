import { describe, expect, it } from "vitest";
import { validateDocument, type ViolationKind } from "@shared/schema/index.js";
import { documentWith } from "./fixtures.js";
import { setActiveLocale } from "@shared/i18n/index.js";

function violationsOf(body: string): readonly { kind: ViolationKind; detail: string }[] {
  const result = validateDocument(documentWith(body));
  return result.ok ? [] : result.violations;
}

function expectRejected(body: string, kind: ViolationKind): void {
  const violations = violationsOf(body);
  expect(
    violations.map((violation) => violation.kind),
    `거부되지 않았다: ${body}`,
  ).toContain(kind);
}

function expectAccepted(body: string): void {
  const result = validateDocument(documentWith(body));
  expect(result.ok, `거부되었다: ${body} / ${JSON.stringify(result)}`).toBe(true);
}

describe("AI 에게 숨김(article data-ai)", () => {
  const withAi = (value: string): string => documentWith("<p>글</p>").replace("<article", `<article data-ai="${value}"`);

  it("hidden 만 받는다", () => {
    expect(validateDocument(withAi("hidden")).ok).toBe(true);
    expect(validateDocument(withAi("visible")).ok).toBe(false);
  });
});

describe("허용 요소", () => {
  const allowed = [
    "<h2>제목</h2>",
    "<h3>제목</h3>",
    "<h4>제목</h4>",
    "<p>문단</p>",
    "<p>2<sup>10</sup> = 1024, V<sub>CC</sub> 와 f<sub>PCLK2</sub></p>",
    "<hr>",
    "<ul><li>항목</li></ul>",
    "<ol><li>항목</li></ol>",
    "<ul><li data-checked=\"true\">완료</li></ul>",
    "<blockquote><p>인용</p></blockquote>",
    '<pre><code data-lang="c">int x;</code></pre>',
    "<table><tbody><tr><td>값</td></tr></tbody></table>",
    "<table><thead><tr><th>머리</th></tr></thead><tbody><tr><td>값</td></tr></tbody></table>",
    '<table><tbody><tr><td colspan="2" rowspan="3" data-align="center" data-valign="bottom" data-bg="yellow" data-width="60,40">칸</td></tr></tbody></table>',
    '<figure data-img="img_a1b2c3d4e5f6"><img src="../a.png"></figure>',
    '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre><figcaption>흐름</figcaption></figure>',
    '<figure data-diagram="mermaid" data-width="60"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre></figure>',
    '<figure data-diagram="mermaid" data-id="dg_0123456789ab"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre></figure>',
    '<figure data-img="img_a1b2c3d4e5f6"><img src="../a.png" width="800" height="600" alt="설명"><figcaption>캡션</figcaption></figure>',
    '<div data-callout="info"><p>안내</p></div>',
    '<div data-callout="tip"><p>팁</p></div>',
    '<div data-math="x^2"></div>',
    "<p><strong>굵게</strong> <em>기울임</em> <u>밑줄</u> <s>취소</s></p>",
    "<p><code>inline</code> 코드</p>",
    "<p>줄<br>바꿈</p>",
    '<p><mark data-color="green">형광</mark></p>',
    '<p><span style="font-family: D2Coding">폰트</span></p>',
    '<p><span data-math="a+b"></span></p>',
    '<p><a href="mailto:a@b.com">메일</a></p>',
    '<p><a href="note://n_1f82b0a4c6d8">노트 링크</a></p>',
  ];

  for (const body of allowed) {
    it(`통과: ${body.slice(0, 48)}`, () => expectAccepted(body));
  }

  it("각주 참조와 항목이 짝을 이루면 통과한다", () => {
    expectAccepted(
      '<p>본문<sup data-fn="1">1</sup></p><section data-footnotes><ol><li id="fn-1">출처</li></ol></section>',
    );
  });
});

describe("금지 요소", () => {
  const cases: readonly [string, ViolationKind][] = [
    ["<script>alert(1)</script>", "disallowedElement"],
    ["<style>body{color:red}</style>", "disallowedElement"],
    ['<iframe src="https://x.com"></iframe>', "disallowedElement"],
    ["<details><summary>접기</summary></details>", "invalidStructure"],
    ["<details><p>제목 없음</p></details>", "invalidStructure"],
    ["<details><summary>a</summary><summary>b</summary><p>둘</p></details>", "invalidStructure"],
    ["<details open><summary>a</summary><p>펼침 저장</p></details>", "disallowedAttribute"],
    ["<p><summary>밖의 제목</summary></p>", "invalidStructure"],
    ["<object data=\"x\"></object>", "disallowedElement"],
    ["<div><p>구분 속성 없는 div</p></div>", "disallowedElement"],
    ["<p><span>구분 속성 없는 span</span></p>", "disallowedElement"],
    ["<section><p>구분 속성 없는 section</p></section>", "disallowedElement"],
    ["<h5>너무 깊은 제목</h5>", "disallowedElement"],
    ["<form><p>폼</p></form>", "disallowedElement"],
  ];

  for (const [body, kind] of cases) {
    it(`거부: ${body.slice(0, 48)}`, () => expectRejected(body, kind));
  }
});

describe("금지 속성", () => {
  const cases: readonly [string, ViolationKind][] = [
    ['<p onclick="alert(1)">클릭</p>', "disallowedAttribute"],
    ['<p onmouseover="x()">호버</p>', "disallowedAttribute"],
    ['<p class="custom">클래스</p>', "disallowedAttribute"],
    ['<p id="anchor">아이디</p>', "disallowedAttribute"],
    ['<p style="color: red">문단에 style</p>', "disallowedAttribute"],
    ['<p data-custom="x">임의 데이터</p>', "disallowedAttribute"],
    ['<ul><li contenteditable="true">편집</li></ul>', "disallowedAttribute"],
  ];

  for (const [body, kind] of cases) {
    it(`거부: ${body.slice(0, 48)}`, () => expectRejected(body, kind));
  }
});

describe("속성 값 검증", () => {
  it("javascript 링크를 거부한다", () => {
    expectRejected('<p><a href="javascript:alert(1)">클릭</a></p>', "invalidAttributeValue");
  });

  it("data 링크를 거부한다", () => {
    expectRejected('<p><a href="data:text/html,x">클릭</a></p>', "invalidAttributeValue");
  });

  it("외부 이미지 주소를 거부한다", () => {
    expectRejected(
      '<figure data-img="img_a1b2c3d4e5f6"><img src="https://evil.com/x.png"></figure>',
      "invalidAttributeValue",
    );
  });

  it("절대 경로 이미지를 거부한다", () => {
    expectRejected(
      '<figure data-img="img_a1b2c3d4e5f6"><img src="/etc/passwd"></figure>',
      "invalidAttributeValue",
    );
  });

  it("정의되지 않은 형광색을 거부한다", () => {
    expectRejected('<p><mark data-color="cyan">x</mark></p>', "invalidAttributeValue");
  });

  it("정의되지 않은 콜아웃 종류를 거부한다", () => {
    expectRejected('<div data-callout="bogus"><p>x</p></div>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-bg="cyan">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td colspan="0">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-width="12px">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-width="0">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-width="101">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-valign="top">x</td></tr></tbody></table>', "invalidAttributeValue");
    expectRejected('<table><tbody><tr><td data-colwidth="120">x</td></tr></tbody></table>', "disallowedAttribute");
  });

  it("다이어그램은 엔진 이름과 pre 하나(+캡션)만 받는다", () => {
    expectRejected('<figure data-diagram="plantuml"><pre><code data-lang="x">a</code></pre></figure>', "invalidAttributeValue");
    expectRejected('<figure data-diagram="mermaid"><figcaption>캡션만</figcaption></figure>', "invalidStructure");
    expectRejected('<figure data-diagram="mermaid" data-width="10"><pre><code data-lang="mermaid">a</code></pre></figure>', "invalidAttributeValue");
    expectRejected('<figure data-diagram="mermaid"><pre><code data-lang="mermaid">a</code></pre><img src="../a.png"></figure>', "invalidStructure");
    expectRejected('<figure data-diagram="mermaid" data-id="img_0123456789ab"><pre><code data-lang="mermaid">a</code></pre></figure>', "invalidAttributeValue");
  });

  it("제목 ID 와 제목 링크: h2~h4 의 data-id 는 h_ ID 만, note 링크는 #h_ 만 받는다", () => {
    expectAccepted('<h2 data-id="h_0123456789ab">가</h2><h4 data-id="h_00000000000f">나</h4><p><a href="note://n_0123456789ab#h_0123456789ab">링크</a></p>');
    expectRejected('<h2 data-id="dg_0123456789ab">가</h2>', "invalidAttributeValue");
    expectRejected('<p><a href="note://n_0123456789ab#개요">링크</a></p>', "invalidAttributeValue");
    expectRejected('<p data-id="h_0123456789ab">문단</p>', "disallowedAttribute");
  });

  it("형식에 맞지 않는 이미지 ID 를 거부한다", () => {
    expectRejected('<figure data-img="img_zz"><img src="../a.png"></figure>', "invalidAttributeValue");
  });

  it("허용되지 않은 스타일 속성을 거부한다", () => {
    expectRejected(
      '<p><span style="position: absolute">x</span></p>',
      "disallowedStyleProperty",
    );
  });

  it("스타일 값의 url() 을 거부한다", () => {
    expectRejected(
      '<p><span style="background-color: url(http://x)">x</span></p>',
      "invalidAttributeValue",
    );
  });

  it("빈 수식을 거부한다", () => {
    expectRejected('<div data-math="  "></div>', "invalidAttributeValue");
  });

  it("잘못된 노트 ID 를 거부한다", () => {
    const result = validateDocument('<article data-id="nope"><h1>제목</h1><p>x</p></article>');
    expect(result.ok).toBe(false);
  });
});

describe("필수 속성", () => {
  it("figure 의 data-img 가 없으면 거부한다", () => {
    expectRejected('<figure><img src="../a.png"></figure>', "missingAttribute");
  });

  it("코드블록의 data-lang 이 없으면 거부한다", () => {
    expectRejected("<pre><code>int x;</code></pre>", "missingAttribute");
  });

  it("a 의 href 가 없으면 거부한다", () => {
    expectRejected("<p><a>링크</a></p>", "missingAttribute");
  });

  it("article 의 data-id 가 없으면 거부한다", () => {
    const result = validateDocument("<article><h1>제목</h1><p>x</p></article>");
    expect(result.ok).toBe(false);
  });
});

describe("구조 검증", () => {
  it("h1 이 없으면 거부한다", () => {
    const result = validateDocument('<article data-id="n_000000000000"><p>본문</p></article>');
    expect(result.ok).toBe(false);
  });

  it("h1 이 두 개면 거부한다", () => {
    expectRejected("<h1>두 번째</h1>", "invalidStructure");
  });

  it("h1 이 첫 자식이 아니면 거부한다", () => {
    const result = validateDocument(
      '<article data-id="n_000000000000"><p>먼저</p><h1>제목</h1></article>',
    );
    expect(result.ok).toBe(false);
  });

  it("본문 안의 h1 을 거부한다", () => {
    expectRejected("<blockquote><h1>인용 속 제목</h1></blockquote>", "invalidStructure");
  });

  it("중첩 article 을 거부한다", () => {
    expectRejected('<article data-id="n_111111111111"><h1>안쪽</h1></article>', "invalidStructure");
  });

  it("ul 직계의 텍스트를 거부한다", () => {
    expectRejected("<ul>텍스트<li>항목</li></ul>", "invalidStructure");
  });

  it("ul 안의 p 를 거부한다", () => {
    expectRejected("<ul><p>문단</p></ul>", "invalidStructure");
  });

  it("표 셀 안의 블록 요소를 거부한다", () => {
    expectRejected(
      "<table><tbody><tr><td><ul><li>항목</li></ul></td></tr></tbody></table>",
      "invalidStructure",
    );
  });

  it("캡션 안의 블록 요소를 거부한다", () => {
    expectRejected(
      '<figure data-img="img_a1b2c3d4e5f6"><img src="../a.png"><figcaption><div data-callout="info"><p>x</p></div></figcaption></figure>',
      "invalidStructure",
    );
  });

  it("인용 안의 인라인 직계 텍스트를 거부한다", () => {
    expectRejected("<blockquote>문단 없이 텍스트</blockquote>", "invalidStructure");
  });

  // p 안의 블록 요소는 HTML 파서가 p 를 자동으로 닫으므로 표현 자체가 불가능하다.
  // 위반이 아니라 형제 요소로 교정되는 것이 정상이다.
  it("p 안의 표는 파서가 형제로 교정하므로 통과한다", () => {
    expectAccepted("<p>앞</p><table><tbody><tr><td>x</td></tr></tbody></table>");
    const result = validateDocument(
      documentWith("<p>앞<table><tbody><tr><td>x</td></tr></tbody></table></p>"),
    );
    expect(result.ok).toBe(true);
  });

  it("img 가 없는 figure 를 거부한다", () => {
    expectRejected(
      '<figure data-img="img_a1b2c3d4e5f6"><figcaption>캡션만</figcaption></figure>',
      "invalidStructure",
    );
  });

  it("figgroup 선언 수와 실제 figure 수가 다르면 거부한다", () => {
    expectRejected(
      '<div data-figgroup="3"><figure data-img="img_111111111111"><img src="../a.png"></figure><figure data-img="img_222222222222"><img src="../b.png"></figure></div>',
      "invalidStructure",
    );
  });

  it("이미지 표시 폭은 20~100 사이 정수만 받는다", () => {
    for (const width of ["19", "101", "50.5", "abc"]) {
      expectRejected(`<figure data-img="img_111111111111" data-width="${width}"><img src="../a.png"></figure>`, "invalidAttributeValue");
    }
  });

  it("figgroup 크기 1 을 거부한다", () => {
    expectRejected(
      '<div data-figgroup="1"><figure data-img="img_111111111111"><img src="../a.png"></figure></div>',
      "invalidAttributeValue",
    );
  });

  it("tbody 가 없는 table 을 거부한다", () => {
    expectRejected("<table><thead><tr><th>머리</th></tr></thead></table>", "invalidStructure");
  });

  it("수식 요소에 자식이 있으면 거부한다", () => {
    expectRejected('<div data-math="x"><p>렌더 결과</p></div>', "invalidStructure");
  });

});

describe("각주 짝 검증", () => {
  it("각주 항목 없이 참조만 있으면 거부한다", () => {
    expectRejected('<p>본문<sup data-fn="1">1</sup></p>', "footnoteMismatch");
  });

  it("없는 항목을 참조하면 거부한다", () => {
    expectRejected(
      '<p>본문<sup data-fn="2">2</sup></p><section data-footnotes><ol><li id="fn-1">출처</li></ol></section>',
      "footnoteMismatch",
    );
  });

  it("참조되지 않는 항목이 있으면 거부한다", () => {
    expectRejected(
      '<p>본문<sup data-fn="1">1</sup></p><section data-footnotes><ol><li id="fn-1">출처</li><li id="fn-2">고아</li></ol></section>',
      "footnoteMismatch",
    );
  });

  it("같은 각주를 두 번 참조하면 거부한다", () => {
    expectRejected(
      '<p>가<sup data-fn="1">1</sup> 나<sup data-fn="1">1</sup></p><section data-footnotes><ol><li id="fn-1">출처</li></ol></section>',
      "footnoteMismatch",
    );
  });
});

describe("문단 정렬", () => {
  it("문단과 제목에 가운데·오른쪽 정렬을 허용한다", () => {
    expectAccepted('<p data-align="center">가운데</p>');
    expectAccepted('<h2 data-align="right">오른쪽 제목</h2>');
  });

  it("왼쪽은 기본이라 저장하지 않고, 정해진 값 밖은 거부한다", () => {
    expectRejected('<p data-align="left">왼쪽</p>', "invalidAttributeValue");
    expectRejected('<p data-align="justify">양쪽</p>', "invalidAttributeValue");
  });

  it("목록 항목에는 정렬을 둘 수 없다", () => {
    expectRejected('<ul><li data-align="center">항목</li></ul>', "disallowedAttribute");
  });
});

describe("검사 메시지의 언어", () => {
  it("화면 언어로 알린다(언어를 정하지 않는 MCP 는 영어)", () => {
    setActiveLocale("en");
    try {
      expect(violationsOf("<p><font>x</font></p>").map((violation) => violation.detail).join("\n")).toContain("isn't allowed");
    } finally {
      setActiveLocale("ko");
    }
  });
});
