import { describe, expect, it } from "vitest";
import { extractNoteText } from "@main/search/note-text.js";

const html = (body: string): string =>
  `<!-- devnote v1 -->\n<article data-id="n_0123456789ab" data-created="2026-11-29T00:00:00.000Z"><h1>I2C 클럭 스트레칭</h1>${body}</article>\n`;

describe("노트 글자 뽑기", () => {
  it("제목·본문·코드·캡션을 칸별로 나누고 ID 를 읽는다", () => {
    const text = extractNoteText(
      html(
        '<p>슬레이브가 <strong>SCL</strong> 을 잡는다</p><pre><code data-lang="c">i2c_write(addr);</code></pre>' +
          '<figure data-img="img_0123456789ab"><img src="x" width="1" height="1"><figcaption>파형 캡처</figcaption></figure>',
      ),
    );
    expect(text.id).toBe("n_0123456789ab");
    expect(text.title).toBe("I2C 클럭 스트레칭");
    expect(text.body).toBe("슬레이브가 SCL 을 잡는다");
    expect(text.code).toBe("i2c_write(addr);");
    expect(text.captions).toBe("파형 캡처");
  });

  it("다이어그램 글자와 캡션은 캡션 칸에, 문법 낱말은 빼고 코드 칸에는 넣지 않는다", () => {
    const text = extractNoteText(
      html(
        '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A([전원 인가]) --&gt; B{센서 응답?}\n  style B fill:#FEF9C3,stroke:#EAB308</code></pre><figcaption>부팅 흐름</figcaption></figure>',
      ),
    );
    expect(text.captions).toContain("전원 인가");
    expect(text.captions).toContain("센서 응답?");
    expect(text.captions).toContain("부팅 흐름");
    expect(text.captions).not.toMatch(/flowchart|style|FEF9C3/);
    expect(text.code).toBe("");
  });

  it("블록 경계에서 줄을 바꿔 앞뒤 글자가 붙지 않는다", () => {
    const text = extractNoteText(html("<ul><li><p>첫째</p></li><li><p>둘째</p></li></ul><table><tbody><tr><td><p>칸</p></td><td><p>값</p></td></tr></tbody></table>"));
    expect(text.body.split("\n")).toEqual(["첫째", "둘째", "칸", "값"]);
  });

  it("각주 번호는 빼고 각주 내용은 본문에 넣는다, 수식은 LaTeX 로 찾는다", () => {
    const text = extractNoteText(
      html('<p>전류<sup data-fn="1">1</sup> <span data-math="I = V/R"></span></p><section data-footnotes><ol><li id="fn-1">옴의 법칙</li></ol></section>'),
    );
    expect(text.body).toContain("옴의 법칙");
    expect(text.body).toContain("I = V/R");
    expect(text.body).not.toMatch(/전류\s*1/);
  });

  it("note:// 링크의 대상 ID 를 모은다", () => {
    const text = extractNoteText(html('<p><a href="note://n_aaaaaaaaaaaa">가</a> <a href="https://x.y">밖</a> <a href="note://n_aaaaaaaaaaaa">또</a></p>'));
    expect(text.links).toEqual(["n_aaaaaaaaaaaa"]);
  });

  it("제목 ID 와 제목 링크를 모으고, 제목 링크도 그 노트의 백링크로 센다", () => {
    const text = extractNoteText(
      html('<h2 data-id="h_111111111111">개요</h2><h3>ID 없음</h3><p><a href="note://n_aaaaaaaaaaaa#h_222222222222">자세한 <b>절</b></a></p>'),
    );
    expect(text.headingIds).toEqual(["h_111111111111"]);
    expect(text.links).toEqual(["n_aaaaaaaaaaaa"]);
    expect(text.headingLinks).toEqual([{ noteId: "n_aaaaaaaaaaaa", headingId: "h_222222222222", text: "자세한 절" }]);
  });
});
