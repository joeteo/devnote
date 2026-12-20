// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { toTistoryHtml } from "../../src/renderer/editor/tistory-html.js";

describe("티스토리용 HTML", () => {
  it("제목·문단·목록을 티스토리 표시로 바꾼다", () => {
    const html = toTistoryHtml('<h2>개요</h2><h3>배경</h3><h4>세부</h4><p data-align="center"><strong>굵게</strong> <em>기울임</em> <mark data-color="yellow">형광</mark> <span style="color: #37b24d">초록</span></p><ul><li><p>하나</p><ul><li><p>안쪽</p></li></ul></li></ul><ol start="3"><li><p>셋</p></li></ol>');
    expect(html).toContain('<h2 data-ke-size="size26">개요</h2>');
    expect(html).toContain('<h3 data-ke-size="size23">배경</h3>');
    expect(html).toContain('<h4 data-ke-size="size20">세부</h4>');
    expect(html).toContain('<p data-ke-size="size16" style="text-align: center;"><b>굵게</b> <i>기울임</i> <span style="background-color: #fff3a3;">형광</span> <span style="color: #37b24d;">초록</span></p>');
    expect(html).toContain('<ul style="list-style-type: disc;" data-ke-list-type="disc"><li>하나<ul style="list-style-type: circle;" data-ke-list-type="circle"><li>안쪽</li></ul></li></ul>');
    expect(html).toContain('<ol style="list-style-type: decimal;" data-ke-list-type="decimal" start="3"><li>셋</li></ol>');
  });

  it("표는 티스토리 표 속성과 칸 너비·정렬·배경을 style 로 옮기고 머리글은 굵게 한다", () => {
    const html = toTistoryHtml('<table><thead><tr><th data-align="center" data-width="30">이름</th><th data-width="70" data-align="center">값</th></tr></thead><tbody><tr><td data-width="30" data-bg="blue">A</td><td data-width="70" data-align="right">1</td></tr></tbody></table>');
    expect(html).toContain('<table style="border-collapse: collapse; width: 100%;" border="1" data-ke-align="alignLeft" data-ke-style="style1"><tbody>');
    expect(html).toContain('<td style="width: 30%; text-align: center;"><b>이름</b></td>');
    expect(html).toContain('<td style="width: 30%; background-color: rgb(208, 235, 255);">A</td>');
    expect(html).toContain('<td style="width: 70%; text-align: right;">1</td>');
  });

  it("코드블록·구분선·인용은 티스토리 블록으로, 그림·다이어그램은 캡션 자리로 남긴다", () => {
    const html = toTistoryHtml('<pre><code data-lang="c">int x = 1 &lt; 2;</code></pre><hr><blockquote><p>인용</p></blockquote><figure data-img="img_0123456789ab"><img src="x.png"><figcaption>보드 사진</figcaption></figure><figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart LR</code></pre><figcaption></figcaption></figure>');
    expect(html).toContain('<pre class="c" data-ke-language="c" data-ke-type="codeblock"><code>int x = 1 &lt; 2;</code></pre>');
    expect(html).toContain('<hr contenteditable="false" data-ke-type="horizontalRule" data-ke-style="style1">');
    expect(html).toContain('<blockquote data-ke-style="style2"><p data-ke-size="size16">인용</p></blockquote>');
    expect(html).toContain('<p data-ke-size="size16">[그림: 보드 사진]</p>');
    expect(html).toContain('<p data-ke-size="size16">[다이어그램]</p>');
  });

  it("바깥 링크만 링크로 두고, 노트 링크·할 일·각주·수식은 글로 옮긴다", () => {
    const html = toTistoryHtml('<p><a href="https://example.com">문서</a> <a href="note://n_0123456789ab">노트</a> 전류<sup data-fn="1">1</sup> <span data-math="I = V/R"></span></p><ul><li data-checked="true"><p>끝남</p></li></ul><section data-footnotes><ol><li id="fn-1">데이터시트</li></ol></section>');
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">문서</a> 노트 전류<sup>[1]</sup> $I = V/R$');
    expect(html).toContain('<li>☑ 끝남</li>');
    expect(html).toContain('<p data-ke-size="size16">[1] 데이터시트</p>');
  });
});
