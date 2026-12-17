import { beforeAll, describe, expect, it } from "vitest";
import type { HighlighterCore } from "shiki/core";
import { codeHighlighter, highlightedHtml, loadCodeLanguage } from "../../src/shared/render/code-tokens.js";
import { renderNote, type RenderServices } from "../../src/shared/render/note-html.js";
import { REFERENCE_LINKED_ID, referenceNoteHtml } from "../fixtures/reference-note.js";

const IMAGE = "img_0123456789ab";
let highlighter: HighlighterCore;

beforeAll(async () => {
  await loadCodeLanguage("c");
  highlighter = await codeHighlighter();
});

function diagramNote(): string {
  return '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>그림</h1><figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre><figcaption>캡션</figcaption></figure></article>';
}

function services(overrides: Partial<RenderServices> = {}): RenderServices {
  return {
    idPrefix: "",
    highlight: (code, language) => (highlighter.getLoadedLanguages().includes(language) ? highlightedHtml(highlighter, code, language) : null),
    imageSource: (imageId) => `data:image/png;base64,${imageId}`,
    diagramSvg: (source) => `<svg data-source="${source.length}"></svg>`,
    noteHref: () => null,
    noteExists: () => true,
    headingExists: () => null,
    fileHref: (dataFile) => `file:///vault/${dataFile}`,
    ...overrides,
  };
}

describe("renderNote", () => {
  it("기준 노트를 편집기와 같은 구조로 그린다(회귀 비교 기준)", async () => {
    const rendered = renderNote(referenceNoteHtml(IMAGE), services());
    expect(rendered).not.toBeNull();
    await expect(rendered!.bodyHtml).toMatchFileSnapshot("./__snapshots__/reference-note.body.html");
  });

  it("줄 번호를 켠 코드블록은 줄마다 감싸고 글자는 그대로 둔다. 버튼 모양 링크는 표시를 남긴다", () => {
    const body = '<pre data-line-numbers=""><code data-lang="text">a\n\nb</code></pre><p><a data-button="" href="https://example.com/">열기</a></p>';
    const html = renderNote(`<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>t</h1>${body}</article>`, services())!.bodyHtml;
    expect(html).toContain('<pre data-line-numbers style="--line-digits: 1"><code><span class="code-line">a\n</span><span class="code-line">\n</span><span class="code-line">b</span></code></pre>');
    expect(html).toContain('<a data-button href="https://example.com/"');
    const styled = renderNote(`<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>t</h1><p><a data-button="solid-green" href="https://example.com/">열기</a></p></article>`, services())!.bodyHtml;
    expect(styled).toContain('<a data-button="solid-green" href="https://example.com/"');
  });

  it("제목은 본문에서 빼고 따로 준다. 제목 1·2·3 은 목차용 id 를 단다", () => {
    const rendered = renderNote(referenceNoteHtml(IMAGE), services({ idPrefix: "n1-" }))!;
    expect(rendered.title).toBe("내보내기 기준 노트");
    expect(rendered.bodyHtml).not.toContain("<h1");
    expect(rendered.headings.map((heading) => [heading.level, heading.text])).toEqual([
      [2, "1. 목록"],
      [3, "1.1 인용과 구분선"],
      [2, "2. 코드"],
      [4, "2.1 세 번째 단계 제목"],
      [2, "3. 표"],
      [2, "4. 수식·각주·이미지"],
    ]);
    expect(rendered.bodyHtml).toContain('<h2 id="n1-h-1">');
  });

  it("파일 링크는 절대 file 주소로 내보내고 앞에 아이콘 자리(file-link)를 둔다", () => {
    const note = '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>링크</h1><p><a data-file="hw/a.pdf" href="../hw/a.pdf">회로도</a></p></article>';
    expect(renderNote(note, services())!.bodyHtml).toContain('<a class="file-link" href="file:///vault/hw/a.pdf" title="hw/a.pdf">회로도</a>');
  });

  it("data-fn 이 없는 sup 은 위첨자, sub 는 아래첨자로 그대로 그린다", () => {
    const note = '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>첨자</h1><p>2<sup>10</sup>, V<sub>CC</sub></p></article>';
    const html = renderNote(note, services())!.bodyHtml;
    expect(html).toContain("<p>2<sup>10</sup>, V<sub>CC</sub></p>");
    expect(html).not.toContain("footnote-ref");
  });

  it("각주는 본문 참조와 문서 끝 목록을 서로 잇는다", () => {
    const html = renderNote(referenceNoteHtml(IMAGE), services({ idPrefix: "n1-" }))!.bodyHtml;
    expect(html).toContain('<sup class="footnote-ref" id="n1-fnref-1" data-preview="TW8819 데이터시트 9.3절"><a href="#n1-fn-1">1</a></sup>');
    expect(html).toContain('<li id="n1-fn-1">TW8819 데이터시트 9.3절 <a class="footnote-back" href="#n1-fnref-1"');
  });

  it("코드는 Shiki 색을 글자색으로 입히고, 코드 글자를 모은다", () => {
    const rendered = renderNote(referenceNoteHtml(IMAGE), services())!;
    expect(rendered.bodyHtml).toMatch(/<span style="color: #[0-9A-Fa-f]{6}">int<\/span>/);
    expect(rendered.codeText).toContain("// 한글 주석");
    expect(rendered.codeText).toContain("inline_code()");
  });

  it("노트 링크: 같은 파일에 든 노트면 그 자리로, 아니면 글자만, 없는 노트면 깨진 링크로 센다", () => {
    const inside = renderNote(referenceNoteHtml(IMAGE), services({ noteHref: (id) => `#${id}` }))!.bodyHtml;
    expect(inside).toContain(`<a class="note-link" href="#${REFERENCE_LINKED_ID}">다른 노트</a>`);
    const outside = renderNote(referenceNoteHtml(IMAGE), services())!.bodyHtml;
    expect(outside).toContain('<span class="note-link">다른 노트</span>');
    const broken = renderNote(referenceNoteHtml(IMAGE), services({ noteExists: () => false }))!;
    expect(broken.brokenLinks).toBe(1);
    expect(broken.bodyHtml).toContain('<span class="note-link broken"');
  });

  it("제목 링크: 같은 파일에 든 제목이면 그 제목 자리로, 제목이 없으면 노트 자리로 가며 깨진 링크로 센다", () => {
    const note = (body: string): string => `<!-- devnote v1 -->\n<article data-id="n_aaaaaaaaaaaa"><h1>노트</h1>${body}</article>`;
    const body = '<h2 data-id="h_111111111111">개요</h2><p><a href="note://n_aaaaaaaaaaaa#h_111111111111">개요로</a> <a href="note://n_aaaaaaaaaaaa#h_222222222222">없는 제목</a></p>';
    const rendered = renderNote(
      note(body),
      services({
        noteHref: (id, heading) => (heading === null ? `#${id}` : `#${id}-${heading}`),
        headingExists: (_id, heading) => heading === "h_111111111111",
      }),
    )!;
    expect(rendered.bodyHtml).toContain('<h2 id="n_aaaaaaaaaaaa-h_111111111111">개요</h2>');
    expect(rendered.bodyHtml).toContain('<a class="note-link" href="#n_aaaaaaaaaaaa-h_111111111111">개요로</a>');
    expect(rendered.bodyHtml).toMatch(/<a class="note-link broken" title="[^"]+" href="#n_aaaaaaaaaaaa">없는 제목<\/a>/);
    expect(rendered.brokenLinks).toBe(1);
  });

  it("수식은 KaTeX 로, 바깥 링크는 새 창으로 연다", () => {
    const rendered = renderNote(referenceNoteHtml(IMAGE), services())!;
    expect(rendered.mathText).toContain("I");
    expect(rendered.bodyHtml).toContain('<span class="math-inline"><span class="katex">');
    expect(rendered.bodyHtml).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">바깥 링크</a>');
  });

  it("이미지를 찾지 못하면 알린다", () => {
    const rendered = renderNote(referenceNoteHtml(IMAGE), services({ imageSource: () => null }))!;
    expect(rendered.missingImages).toEqual([IMAGE, IMAGE, IMAGE]);
  });

  it("체크 목록은 편집기처럼 상자와 글을 나눈다", () => {
    const html = renderNote(referenceNoteHtml(IMAGE), services())!.bodyHtml;
    expect(html).toContain('<ul data-type="taskList"><li data-checked="true"><label><input type="checkbox" disabled checked></label><div>끝낸 일</div></li>');
  });
  it("번호 목록은 시작 번호를 지킨다", () => {
    const note = '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>목록</h1><ol start="4"><li>넷</li></ol><ol><li>하나</li></ol></article>';
    const html = renderNote(note, services())!.bodyHtml;
    expect(html).toContain('<ol start="4"><li>넷</li></ol>');
    expect(html).toContain("<ol><li>하나</li></ol>");
  });

  it("다이어그램은 그린 SVG 를 흰 카드에 넣고, 그림이 없으면 코드블록으로 보인다", () => {
    const drawn = renderNote(diagramNote(), services());
    expect(drawn?.bodyHtml).toContain('<figure data-diagram="mermaid" class="has-caption"><div class="diagram-frame"><svg data-source="22"></svg></div><figcaption>캡션</figcaption></figure>');
    const sized = renderNote(diagramNote().replace('<figure data-diagram="mermaid">', '<figure data-diagram="mermaid" data-width="60">'), services());
    expect(sized?.bodyHtml).toContain('<figure data-diagram="mermaid" data-width="60" style="--figure-width: 60%" class="has-caption">');
    const plain = renderNote(diagramNote(), services({ diagramSvg: () => null }));
    expect(plain?.bodyHtml).toContain('class="code-block"');
    expect(plain?.bodyHtml).toContain("flowchart TD");
  });
});
