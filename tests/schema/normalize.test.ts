import { describe, expect, it } from "vitest";
import { DOCUMENT_HEADER, asNewDocument, headingsOf, normalizeDocument, readDocumentMeta, validateDocument, withHeadingId } from "@shared/schema/index.js";
import { FULL_DOCUMENT, documentWith } from "./fixtures.js";

function normalizeOrThrow(html: string): string {
  const result = normalizeDocument(html);
  if (!result.ok) {
    throw new Error(`정규화 실패: ${JSON.stringify(result.violations, null, 2)}`);
  }
  return result.html;
}

describe("파일 링크", () => {
  it("href 를 data-file 로 다시 계산하고 data-file 을 앞에 둔다", () => {
    const result = normalizeDocument(documentWith('<p><a href="x" data-file="hw/a b.pdf">글</a><a data-file="C:\\HW\\b.pdf">글</a></p>'), {
      fileHref: (dataFile) => (dataFile.startsWith("C:") ? "file:///C:/HW/b.pdf" : `../${encodeURI(dataFile)}`),
    });
    expect(result.ok && result.html).toContain('<a data-file="hw/a b.pdf" href="../hw/a%20b.pdf">글</a><a data-file="C:\\HW\\b.pdf" href="file:///C:/HW/b.pdf">글</a>');
  });

  it("data-file 없는 파일 주소와 Vault 밖으로 나가는 상대 경로를 받지 않는다", () => {
    expect(normalizeDocument(documentWith('<p><a href="../a.pdf">글</a></p>')).ok).toBe(false);
    expect(normalizeDocument(documentWith('<p><a href="file:///C:/a.pdf">글</a></p>')).ok).toBe(false);
    expect(normalizeDocument(documentWith('<p><a data-file="../a.pdf" href="../../a.pdf">글</a></p>')).ok).toBe(false);
    expect(normalizeDocument(documentWith('<p><a data-file="a.pdf" href="javascript:alert(1)">글</a></p>')).ok).toBe(false);
  });
});

describe("노트 속성", () => {
  it("페이지 구분 표시는 data-page-view=\"on\" 만 받고 메타로 읽는다", () => {
    const on = '<article data-id="n_0123456789ab" data-page-view="on"><h1>t</h1><p></p></article>';
    const result = normalizeDocument(on);
    expect(result.ok && result.html).toContain('data-page-view="on"');
    expect(readDocumentMeta(on)?.pageView).toBe(true);
    expect(readDocumentMeta('<article data-id="n_0123456789ab"><h1>t</h1></article>')?.pageView).toBe(false);
    expect(normalizeDocument(on.replace('"on"', '"yes"')).ok).toBe(false);
  });
});

describe("모양을 정하는 속성", () => {
  it("코드블록의 줄 번호와 버튼 모양 링크를 저장에 남긴다", () => {
    const body = '<pre data-line-numbers=""><code data-lang="c">int a;</code></pre><p><a data-button="" href="https://example.com/">열기</a></p>';
    const html = normalizeOrThrow(documentWith(body));
    expect(html).toContain('<pre data-line-numbers=""><code data-lang="c">int a;</code></pre>');
    expect(html).toContain('<a data-button="" href="https://example.com/">열기</a>');
    expect(normalizeDocument(documentWith('<p><a data-button="solid-pink" href="https://example.com/">열기</a></p>')).ok).toBe(false);
    expect(normalizeDocument(documentWith('<pre data-line-numbers="3"><code data-lang="c">a</code></pre>')).ok).toBe(false);
  });
});

describe("정규 직렬화", () => {
  it("모든 허용 요소를 쓴 문서를 통과시킨다", () => {
    expect(normalizeDocument(FULL_DOCUMENT).ok).toBe(true);
  });

  it("두 번 직렬화하면 바이트가 동일하다", () => {
    const once = normalizeOrThrow(FULL_DOCUMENT);
    const twice = normalizeOrThrow(once);
    expect(twice).toBe(once);
  });

  it("세 번째도 동일하다", () => {
    const once = normalizeOrThrow(FULL_DOCUMENT);
    expect(normalizeOrThrow(normalizeOrThrow(once))).toBe(once);
  });

  it("정규화 결과는 다시 검증을 통과한다", () => {
    expect(validateDocument(normalizeOrThrow(FULL_DOCUMENT)).ok).toBe(true);
  });

  it("헤더를 항상 선두에 붙인다", () => {
    const output = normalizeOrThrow(documentWith("<p>본문</p>"));
    expect(output.startsWith(`${DOCUMENT_HEADER}\n`)).toBe(true);
  });

  it("헤더가 없던 입력에도 헤더가 붙고, 두 번째 정규화에서 중복되지 않는다", () => {
    const once = normalizeOrThrow(documentWith("<p>본문</p>"));
    const twice = normalizeOrThrow(once);
    expect(twice).toBe(once);
    expect(twice.split(DOCUMENT_HEADER).length - 1).toBe(1);
  });

  it("속성 순서를 규칙 순서로 고정한다", () => {
    const shuffled = `<article data-updated="2026-11-28T11:00:00+09:00" data-id="${"n_000000000000"}" data-created="2026-11-28T10:12:00+09:00"><h1>제목</h1><p>본문</p></article>`;
    expect(normalizeOrThrow(shuffled)).toContain(
      '<article data-id="n_000000000000" data-created="2026-11-28T10:12:00+09:00" data-updated="2026-11-28T11:00:00+09:00">',
    );
  });

  it("스타일 선언 순서와 간격을 고정한다", () => {
    const html = documentWith(
      '<p><span style="font-size:14px;color:#c00000">주의</span></p>',
    );
    expect(normalizeOrThrow(html)).toContain(
      '<span style="color: #c00000; font-size: 14px">주의</span>',
    );
  });

  it("들여쓰기가 달라도 같은 결과로 모인다", () => {
    const compact = `<article data-id="n_000000000000"><h1>제목</h1><ul><li>하나</li><li>둘</li></ul></article>`;
    const spread = `<article data-id="n_000000000000">
        <h1>제목</h1>
        <ul>
              <li>하나</li>
              <li>둘</li>
        </ul>
      </article>`;
    expect(normalizeOrThrow(spread)).toBe(normalizeOrThrow(compact));
  });

  it("인라인 사이의 공백을 지우지 않는다", () => {
    const html = documentWith("<p><strong>가</strong> <em>나</em></p>");
    expect(normalizeOrThrow(html)).toContain("<strong>가</strong> <em>나</em>");
  });

  it("코드블록 내부 공백과 줄바꿈을 그대로 보존한다", () => {
    const code = "if (0 === x) {\n    return;\n}";
    const html = documentWith(`<pre><code data-lang="c">${code}</code></pre>`);
    const output = normalizeOrThrow(html);
    expect(output).toContain(code);
    expect(normalizeOrThrow(output)).toBe(output);
  });

  it("특수문자를 이스케이프하고 왕복에도 변하지 않는다", () => {
    const html = documentWith("<p>a &amp; b &lt; c</p>");
    const output = normalizeOrThrow(html);
    expect(output).toContain("a &amp; b &lt; c");
    expect(normalizeOrThrow(output)).toBe(output);
  });

  it("중첩 목록이 있는 li 를 안정적으로 직렬화한다", () => {
    const html = documentWith("<ul><li>부모<ul><li>자식</li></ul></li></ul>");
    const output = normalizeOrThrow(html);
    expect(output).toContain("<li>부모");
    expect(normalizeOrThrow(output)).toBe(output);
  });
});


describe("다이어그램 ID", () => {
  const diagram = (id?: string): string =>
    `<figure data-diagram="mermaid"${id === undefined ? "" : ` data-id="${id}"`}><pre><code data-lang="mermaid">flowchart TD</code></pre></figure>`;
  const sequence = (): (() => string) => {
    let next = 0;
    return () => `dg_${String((next += 1)).padStart(12, "0")}`;
  };
  const idsOf = (html: string): string[] => [...html.matchAll(/data-id="(dg_[0-9a-f]+)"/g)].map((match) => match[1] ?? "");

  it("만드는 함수를 주지 않으면 ID 를 건드리지 않는다", () => {
    const output = normalizeOrThrow(documentWith(diagram()));
    expect(idsOf(output)).toEqual([]);
  });

  it("없는 ID 를 채우고, 있는 ID 는 그대로 둔다", () => {
    const result = normalizeDocument(documentWith(diagram() + diagram("dg_aaaaaaaaaaaa")), { diagramIds: { create: sequence() } });
    expect(result.ok && idsOf(result.html)).toEqual(["dg_000000000001", "dg_aaaaaaaaaaaa"]);
  });

  it("겹치는 ID 는 뒤의 것을 새로 준다", () => {
    const result = normalizeDocument(documentWith(diagram("dg_aaaaaaaaaaaa") + diagram("dg_aaaaaaaaaaaa")), { diagramIds: { create: sequence() } });
    expect(result.ok && idsOf(result.html)).toEqual(["dg_aaaaaaaaaaaa", "dg_000000000001"]);
  });

  it("renew 면 모두 새로 준다(노트 복제)", () => {
    const result = normalizeDocument(documentWith(diagram("dg_aaaaaaaaaaaa")), { diagramIds: { create: sequence(), renew: true } });
    expect(result.ok && idsOf(result.html)).toEqual(["dg_000000000001"]);
  });
});

describe("다이어그램 엔진", () => {
  it("data-diagram·data-lang 은 코드가 정한다(AI 가 WaveDrom 코드에 mermaid 라고 적어도 맞춘다)", () => {
    const wrong = '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">{signal: [{name: \'CLK\', wave: \'p.\'}]}</code></pre></figure>';
    const output = normalizeOrThrow(documentWith(wrong));
    expect(output).toContain('<figure data-diagram="wavedrom">');
    expect(output).toContain('<pre><code data-lang="wavedrom">{signal:');
    const mermaid = normalizeOrThrow(documentWith('<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">flowchart TD</code></pre></figure>'));
    expect(mermaid).toContain('<figure data-diagram="mermaid">');
    expect(mermaid).toContain('<pre><code data-lang="mermaid">flowchart TD');
  });
});

describe("제목 ID", () => {
  it("겹치는 제목 ID 는 뒤의 것을 지운다(같은 노트에 복사해 붙인 제목)", () => {
    const output = normalizeOrThrow(documentWith('<h2 data-id="h_0123456789ab">가</h2><details><summary>접기</summary><h3 data-id="h_0123456789ab">나</h3></details>'));
    expect(output).toContain('<h2 data-id="h_0123456789ab">가</h2>');
    expect(output).toContain("<h3>나</h3>");
  });

  it("노트를 복사하면 자기 제목을 가리키던 링크만 사본으로 바꾼다", () => {
    const source = documentWith('<h2 data-id="h_0123456789ab">가</h2><p><a href="note://n_0123456789ab#h_0123456789ab">위</a> <a href="note://n_0123456789ab">노트</a> <a href="note://n_aaaaaaaaaaaa#h_0123456789ab">남</a></p>').replace(/data-id="n_[0-9a-f]+"/, 'data-id="n_0123456789ab"');
    const copied = asNewDocument(source, "n_bbbbbbbbbbbb", "사본", "2026-12-17T00:00:00.000Z", () => "dg_000000000001");
    expect(copied.ok).toBe(true);
    const html = copied.ok ? copied.html : "";
    expect(html).toContain('<h2 data-id="h_0123456789ab">가</h2>');
    expect(html).toContain('href="note://n_bbbbbbbbbbbb#h_0123456789ab"');
    expect(html).toContain('href="note://n_0123456789ab">노트');
    expect(html).toContain('href="note://n_aaaaaaaaaaaa#h_0123456789ab"');
  });

  it("다른 노트의 제목에 ID 를 줄 때 수정일은 그대로 두고, 제목 글자가 다르면 주지 않는다", () => {
    const stamped = normalizeDocument(documentWith('<h2>가</h2><div data-callout="info"><h3>나</h3></div>'), { updatedAt: "2026-12-01T00:00:00.000Z" });
    const html = stamped.ok ? stamped.html : "";
    expect(headingsOf(html).map((heading) => [heading.level, heading.text, heading.id])).toEqual([[1, "가", null], [2, "나", null]]);
    const given = withHeadingId(html, 1, "나", () => "h_00000000000b");
    expect(given.ok && given.id).toBe("h_00000000000b");
    const updated = (text: string): string | undefined => /data-updated="([^"]*)"/.exec(text)?.[1];
    expect(given.ok && given.html !== null && updated(given.html)).toBe("2026-12-01T00:00:00.000Z");
    expect(given.ok && given.html).toContain('<h3 data-id="h_00000000000b">나</h3>');
    expect(withHeadingId(html, 1, "다", () => "h_00000000000c").ok).toBe(false);
  });
});
