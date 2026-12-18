// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { toMarkdown } from "../../src/renderer/editor/markdown-export.js";
import { withoutCommonIndent } from "../../src/renderer/editor/markdown-clipboard.js";
import { looksLikeMarkdown, markdownToEditorHtml } from "../../src/renderer/editor/markdown-import.js";
import { editorToStoredHtml, storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";
import { setActiveLocale } from "../../src/shared/i18n/index.js";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** 마크다운을 편집기에 넣고 저장 형식으로 꺼낸다. */
function imported(markdown: string): string {
  editor = new Editor({ extensions: editorExtensions(), content: markdownToEditorHtml(markdown) });
  return editorToStoredHtml(editor.getHTML());
}

function exported(storedBody: string): ReturnType<typeof toMarkdown> {
  editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(storedBody) });
  return toMarkdown(editor.state.doc.content);
}

describe("파일 링크 마크다운", () => {
  it("파일 링크는 file 주소 링크로 쓴다", () => {
    const result = exported('<p><a data-file="D:\\HW\\회로도 v2.pdf" href="file:///D:/HW/x.pdf">회로도</a></p>');
    expect(result.markdown).toBe("[회로도](file:///D:/HW/%ED%9A%8C%EB%A1%9C%EB%8F%84%20v2.pdf)");
    expect(result.losses).toEqual([]);
  });
});

describe("마크다운 붙여넣기", () => {
  it("마크다운처럼 보이는 글만 바꾼다", () => {
    expect(looksLikeMarkdown("# 제목\n본문")).toBe(true);
    expect(looksLikeMarkdown("- 하나\n- 둘")).toBe(true);
    expect(looksLikeMarkdown("**굵게** 쓴 문장")).toBe(true);
    expect(looksLikeMarkdown("그냥 문장입니다.\n다음 줄입니다.")).toBe(false);
  });

  it("# 하나가 제목 1, 코드블록 언어, 표, 체크박스", () => {
    const html = imported(
      "# 설치\n\n## 세부\n\n```c\nint x;\n```\n\n| 명령 | 설명 |\n|---|---|\n| ls | 목록 |\n\n- [x] 끝남\n- [ ] 남음",
    );
    expect(html).toContain("<h2>설치</h2>");
    expect(html).toContain("<h3>세부</h3>");
    expect(html).toContain('<pre><code data-lang="c">int x;</code></pre>');
    expect(html).toMatch(/<thead><tr><th>명령<\/th><th>설명<\/th><\/tr><\/thead><tbody><tr><td>ls<\/td><td>목록<\/td><\/tr><\/tbody>/);
    expect(html).toContain('<li data-checked="true">끝남</li><li data-checked="false">남음</li>');
  });

  it("문단 사이 빈 줄은 빈 문단이 되고, 내보내면 다시 빈 줄 하나다", () => {
    const html = imported("첫 문단\n\n둘째 문단\n\n## 제목\n\n셋째");
    expect(html).toContain("<p>첫 문단</p><p></p><p>둘째 문단</p><h3>제목</h3><p>셋째</p>");
    expect(exported(html).markdown).toContain("첫 문단\n\n둘째 문단\n\n");
  });

  it("각주·수식·콜아웃·형광", () => {
    const html = imported(
      "전류는 $I = V/R$ 이다[^a].\n\n$$\nE = mc^2\n$$\n\n> [!WARNING]\n> 재부팅이 필요합니다\n\n==중요== 한 줄\n\n[^a]: 옴의 법칙",
    );
    expect(html).toContain('<span data-math="I = V/R"></span>');
    expect(html).toContain('<div data-math="E = mc^2"></div>');
    expect(html).toContain('<div data-callout="warn"><p>재부팅이 필요합니다</p></div>');
    expect(html).toContain('<mark data-color="yellow">중요</mark>');
    expect(html).toContain('<sup data-fn="1">1</sup>');
    expect(html).toContain('<li id="fn-1">옴의 법칙</li>');
  });

  it("콜아웃 종류: IMPORTANT 는 중요, ABSTRACT·SUMMARY·TLDR 는 요약", () => {
    expect(imported("> [!IMPORTANT]\n> 핵심")).toContain('<div data-callout="important"><p>핵심</p></div>');
    for (const name of ["ABSTRACT", "SUMMARY", "TLDR"]) {
      expect(imported(`> [!${name}]\n> 한 줄 요약`)).toContain('<div data-callout="summary"><p>한 줄 요약</p></div>');
    }
  });

  it("<details><summary> 는 접기 글이 된다", () => {
    const nextLine = imported("<details>\n<summary>빌드 <b>로그</b></summary>\n\n- 하나\n- 둘\n\n</details>\n\n뒤");
    expect(nextLine).toContain("<details><summary>빌드 로그</summary><ul><li>하나</li><li>둘</li></ul></details><p>뒤</p>");
    const sameLine = imported("<details><summary>바깥</summary>\n\na\n\n<details><summary>안쪽</summary>\n\nb\n\n</details>\n</details>");
    expect(sameLine).toContain("<details><summary>바깥</summary><p>a</p><details><summary>안쪽</summary><p>b</p></details></details>");
    expect(looksLikeMarkdown("<details>\n<summary>로그</summary>\n긴 로그\n</details>")).toBe(true);
  });

  it("코드 펜스 안의 <details> 는 글자로 둔다", () => {
    const html = imported("```html\n<details>\n<summary>x</summary>\n</details>\n```");
    expect(html).toContain("&lt;details&gt;\n&lt;summary&gt;x&lt;/summary&gt;\n&lt;/details&gt;</code></pre>");
    expect(html).not.toContain("<details>");
  });

  it("```wavedrom 코드블록도 다이어그램이 된다", () => {
    expect(imported("```wavedrom\n{signal: [{name: 'CLK', wave: 'p..'}]}\n```")).toBe('<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{signal: [{name: \'CLK\', wave: \'p..\'}]}</code></pre></figure>');
  });

  it("```mermaid 코드블록은 다이어그램이 된다", () => {
    expect(imported("```mermaid\nflowchart TD\n  A --> B\n```")).toBe('<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre></figure>');
  });

  it("코드 안의 $ 와 == 는 그대로 둔다", () => {
    const html = imported("`a == b` 와 `$x$`");
    expect(html).toContain("<code>a == b</code>");
    expect(html).toContain("<code>$x$</code>");
  });
});

describe("마크다운으로 복사", () => {
  it("구조는 살리고 손실을 알린다", () => {
    const { markdown, losses } = exported(
      '<h2>설치</h2><p><strong>굵게</strong> <u>밑줄</u> <span style="color: #f03e3e">빨강</span> <a href="https://a.com">링크</a></p>' +
        '<ul><li data-checked="true">끝</li></ul><pre><code data-lang="c">int x;</code></pre>' +
        '<table><tbody><tr><td colspan="2">합침</td></tr><tr><td>a</td><td>b</td></tr></tbody></table>',
    );
    expect(markdown).toContain("# 설치");
    expect(markdown).toContain("**굵게** 밑줄 빨강 [링크](https://a.com)");
    expect(markdown).toContain("- [x] 끝");
    expect(markdown).toContain("```c\nint x;\n```");
    expect(markdown).toContain("| 합침 |  |\n| --- | --- |\n| a | b |");
    // 겉모양(밑줄·글자색)은 말없이 버리고 구조가 바뀌는 것만 알린다
    expect(losses).toEqual(["병합한 셀"]);
  });

  it("손실 이름은 화면 언어를 따른다", () => {
    setActiveLocale("en");
    try {
      const { losses } = exported('<table><tbody><tr><td colspan="2">a</td></tr></tbody></table><p><a href="note://n_0123456789ab">x</a></p>');
      expect(losses).toEqual(["merged cells", "note links"]);
    } finally {
      setActiveLocale("ko");
    }
  });

  it("위첨자·아래첨자는 HTML 태그로 둔다", () => {
    expect(exported("<p>2<sup>10</sup>, H<sub>2</sub>O</p>").markdown).toBe("2<sup>10</sup>, H<sub>2</sub>O");
  });

  it("다이어그램은 ```mermaid 코드블록, 캡션은 아래 문단", () => {
    const result = exported('<figure data-diagram="mermaid"><pre><code data-lang="mermaid">sequenceDiagram\n  M-&gt;&gt;S: 요청</code></pre><figcaption>통신 순서</figcaption></figure>');
    expect(result.markdown).toBe("```mermaid\nsequenceDiagram\n  M->>S: 요청\n```\n\n통신 순서");
    expect(result.losses).toEqual([]);
  });

  it("WaveDrom 다이어그램은 파일 내보내기에서 SVG 그림 + ```wavedrom 코드블록, 클립보드에서는 코드블록만", () => {
    const body = '<figure data-diagram="wavedrom" data-id="dg_0123456789ab"><pre><code data-lang="wavedrom">{reg: [{name: \'EN\', bits: 1}]}</code></pre><figcaption>제어</figcaption></figure>';
    editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(body) });
    const file = toMarkdown(editor.state.doc.content, { diagramPath: (name) => `note.assets/${name}` });
    expect(file.markdown).toBe("![제어](note.assets/dg_0123456789ab.svg)\n\n```wavedrom\n{reg: [{name: 'EN', bits: 1}]}\n```\n\n제어");
    expect(file.diagramFiles).toEqual([{ fileName: "dg_0123456789ab.svg", source: "{reg: [{name: 'EN', bits: 1}]}" }]);
    expect(toMarkdown(editor.state.doc.content).markdown).toBe("```wavedrom\n{reg: [{name: 'EN', bits: 1}]}\n```\n\n제어");
  });

  it("접기 글은 <details> 로, 안쪽은 마크다운으로", () => {
    expect(exported("<details><summary>a < b</summary><p><strong>굵게</strong></p></details>").markdown).toBe("<details>\n<summary>a &lt; b</summary>\n\n**굵게**\n\n</details>");
  });

  it("콜아웃·수식·각주", () => {
    const { markdown, losses } = exported(
      '<div data-callout="tip"><p>팁</p></div><p>식 <span data-math="x^2"></span><sup data-fn="1">1</sup></p><div data-math="E=mc^2"></div>' +
        '<section data-footnotes=""><ol><li id="fn-1">출처</li></ol></section>',
    );
    expect(markdown).toContain("> [!TIP]\n> 팁");
    expect(exported('<div data-callout="important"><p>핵심</p></div>').markdown).toContain("> [!IMPORTANT]\n> 핵심");
    expect(exported('<div data-callout="summary"><p>요약</p></div>').markdown).toContain("> [!ABSTRACT]\n> 요약");
    expect(markdown).toContain("식 $x^2$[^1]");
    expect(markdown).toContain("$$\nE=mc^2\n$$");
    expect(markdown).toContain("[^1]: 출처");
    expect(losses).toEqual([]);
  });
});

describe("들여 쓴 줄 붙여넣기", () => {
  it("탭·4칸 들여 쓴 줄은 코드블록이 아니라 글이다", () => {
    for (const source of ["\tID : 1234\n- 항목", "설정\n\n\tID : 1234\n- 항목"]) {
      const html = imported(source);
      expect(html).not.toContain("<pre>");
      expect(html).toContain("<p>ID : 1234</p>");
    }
  });

  it("목록 안 둘째 문단은 목록에 남고, 펜스 코드블록은 그대로다", () => {
    expect(imported("- a\n\n    둘째 문단")).toBe("<ul><li>a<br>둘째 문단</li></ul>");
    expect(imported("```c\nint x;\n```")).toContain('<pre><code data-lang="c">');
  });
});

describe("공통 들여쓰기", () => {
  it("모든 줄에 붙은 들여쓰기만 걷고, 줄 사이 단계 차이는 남긴다", () => {
    expect(withoutCommonIndent("    - ID : admin\r\n    - PW : 1234")).toBe("- ID : admin\n- PW : 1234");
    expect(withoutCommonIndent("\t- 서버\n\n\t\t- ID")).toBe("- 서버\n\n\t- ID");
    expect(withoutCommonIndent("설정\n\tID : 1234")).toBe("설정\n\tID : 1234");
    expect(imported(withoutCommonIndent("    - ID : admin\n    - PW : 1234"))).toBe("<ul><li>ID : admin</li><li>PW : 1234</li></ul>");
  });
});

describe("줄바꿈 붙여넣기", () => {
  it("줄 하나 바꿈은 줄바꿈으로 남는다. 코드블록 안 줄바꿈은 그대로다", () => {
    expect(imported("첫 줄\n**둘째** 줄")).toBe("<p>첫 줄<br><strong>둘째</strong> 줄</p>");
    expect(imported("```c\nint x;\nint y;\n```")).toContain("int x;\nint y;");
  });
});
