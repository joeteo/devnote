// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeDocument } from "@shared/schema/index.js";
import { fileLinkHref, imageSourceOf } from "@shared/vault-model/index.js";
import { editorExtensions } from "../../src/renderer/editor/extensions.js";
import { composeNoteDocument, parseNoteDocument } from "../../src/renderer/editor/note-document.js";
import { editorToStoredHtml, storedToEditorHtml } from "../../src/renderer/editor/schema-bridge.js";

const ARTICLE = '<article data-id="n_0123456789ab" data-created="2026-11-28T00:00:00.000Z" data-updated="2026-11-28T00:00:00.000Z">';

function normalized(body: string): string {
  // 저장할 때 main 이 하는 대로 이미지 src 를 노트 위치에서 계산한다
  const result = normalizeDocument(`${ARTICLE}<h1>제목</h1>${body}</article>`, {
    imageSource: (imageId) => imageSourceOf("개발환경", imageId),
    fileHref: (dataFile) => fileLinkHref(dataFile, "개발환경"),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.violations));
  return result.html;
}

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** 저장 형식 → 편집기 → 저장 형식. 정규화 결과가 같아야 한다. */
function roundTrip(body: string): string {
  editor = new Editor({ extensions: editorExtensions(), content: storedToEditorHtml(body) });
  return normalized(editorToStoredHtml(editor.getHTML()));
}

const CASES: Record<string, string> = {
  "문단과 제목": "<h2>설치</h2><p>본문</p><h3>세부</h3><h4>더 세부</h4><p></p>",
  "인라인 서식": "<p><strong>굵게</strong> <em>기울임</em> <u>밑줄</u> <s>취소</s></p>",
  "위첨자·아래첨자": "<p>2<sup>10</sup> = 1024, V<sub>CC</sub>, <strong>f<sub>PCLK2</sub></strong></p>",
  "형광": '<p><mark data-color="yellow">노랑</mark> <mark data-color="gray">회색</mark></p>',
  "글자색·폰트·크기": '<p><span style="color: #f03e3e; font-family: D2Coding, monospace; font-size: 19px">코드</span></p>',
  "불릿 목록 중첩": "<ul><li>하나<ul><li>하나-하나</li></ul></li><li>둘</li></ul>",
  "번호 목록": "<ol><li>첫째</li><li>둘째</li></ol>",
  "번호 목록 시작 번호": '<ol start="4"><li>넷째</li><li>다섯째</li></ol>',
  "체크박스 목록": '<ul><li data-checked="true">끝남</li><li data-checked="false">남음</li></ul>',
  "줄바꿈": "<p>첫 줄<br>둘째 줄</p>",
  "정렬": '<h2 data-align="center">가운데 제목</h2><p data-align="right">오른쪽</p><p>왼쪽</p>',
  "인라인 코드": "<p>먼저 <code>wsl --install</code> 을 실행합니다</p>",
  "인용": "<blockquote><p>첫 문단</p><p>둘째 문단</p></blockquote>",
  "구분선": "<p>위</p><hr><p>아래</p>",
  "줄 번호 코드블록": '<pre data-line-numbers=""><code data-lang="c">int a;\n\nint b;</code></pre>',
  "버튼 모양과 색": '<p><a data-button="solid-green" href="https://example.com/">열기</a> <a data-button="soft-red" data-file="docs/a.pdf" href="../docs/a.pdf">회로도</a></p>',
  "버튼 모양 링크": '<p>앞 <a data-button="" href="https://example.com/">열기</a> <a data-button="" href="note://n_0123456789ab">노트</a></p>',
  "구분선 색": '<p>위</p><hr data-color="blue"><p>아래</p>',
  "페이지 나누기": '<p>앞 페이지</p><div data-page-break=""></div><p>다음 페이지</p>',
  "코드블록": '<pre><code data-lang="c">int main(void)\n{\n    return a &lt; b;\n}</code></pre><pre><code data-lang="text">plain</code></pre>',
  "콜아웃 6종": '<div data-callout="info"><p>정보</p></div><div data-callout="warn"><p>주의</p><ul><li>목록</li></ul></div><div data-callout="danger"><h3>경고</h3><pre><code data-lang="c">x</code></pre></div><div data-callout="tip"><p>팁</p></div>' +
    '<div data-callout="summary"><p>요약</p></div><div data-callout="important"><p>중요</p></div>',
  "표 머리글 행": "<table><thead><tr><th>이름</th><th>값</th></tr></thead><tbody><tr><td>a</td><td><strong>b</strong></td></tr><tr><td></td><td>c<br>d</td></tr></tbody></table>",
  "표 조건부 색": '<table><tbody><tr><td data-when="out:900~1100" data-when-bg="red" data-when-hit="on">1200</td><td data-when="&gt;0x10" data-when-bg="green">3</td></tr></tbody></table>',
  "표 정렬 표시": '<table><thead><tr><th data-sort="asc">핀</th><th>번호</th></tr></thead><tbody><tr><td>R1</td><td>1</td></tr></tbody></table>',
  "표 수식·숫자 서식": '<table><tbody><tr><td>0x1F</td><td>0x34</td><td data-formula="=(A1&lt;&lt;8)|B1" data-hex="on" data-digits="6">0x001F34</td></tr><tr><td data-value="1500000" data-comma="on" data-decimals="2">1,500,000.00</td><td data-formula="=SUM(A1:B1)">83</td><td data-formula="=1/0">#오류</td></tr></tbody></table>',
  "표 병합·정렬·배경·너비": '<table><tbody><tr><td colspan="2" data-align="center" data-valign="middle" data-bg="yellow" data-width="60,40">합침</td></tr><tr><td rowspan="2" data-bg="blue">세로</td><td data-align="right">a</td></tr><tr><td>b</td></tr></tbody></table>',
  "머리글 열": "<table><tbody><tr><th>행 머리</th><td>값</td></tr></tbody></table>",
  "제목 ID 와 제목 링크": '<h2 data-id="h_0123456789ab">개요</h2><h3 data-align="center" data-id="h_00000000000a">세부</h3><p><a href="note://n_0123456789ab#h_0123456789ab">개요로</a></p>',
  "링크": '<p><a href="note://n_0123456789ab">다른 노트</a> 와 <a href="https://example.com/a?b=1">바깥</a>, <a href="mailto:a@b.co">메일</a></p>',
  "파일 링크": '<p><a data-file="datasheets/STM32 F4.pdf" href="../../datasheets/STM32%20F4.pdf">데이터시트</a> 와 <a data-file="D:\\HW\\회로도.pdf" href="file:///D:/HW/%ED%9A%8C%EB%A1%9C%EB%8F%84.pdf"><strong>회로도</strong></a></p>',
  "각주": '<p>가<sup data-fn="1">1</sup> 나<sup data-fn="2">2</sup></p><section data-footnotes=""><ol><li id="fn-1">첫째 <strong>굵게</strong></li><li id="fn-2">둘째</li></ol></section>',
  "수식": '<p>전류는 <span data-math="I = V/R"></span> 로 구한다.</p><div data-math="P_{avg} = \\frac{1}{T}\\int_0^T v(t)i(t)\\,dt"></div>',
  "이미지와 캡션": '<figure data-img="img_0123456789ab"><img src="../../assets/img_0123456789ab/composite.png" width="820" height="460"><figcaption>기능 체크 <strong>화면</strong></figcaption></figure>',
  "캡션 없는 이미지": '<p>위</p><figure data-img="img_0123456789ab"><img src="../../assets/img_0123456789ab/composite.png" width="10" height="20"></figure><p>아래</p>',
  "다이어그램과 캡션": '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A[부팅] --&gt; B{"응답?"}\n  B --&gt;|예| C</code></pre><figcaption>초기화 <strong>흐름</strong></figcaption></figure>',
  "크기를 정한 다이어그램": '<figure data-diagram="mermaid" data-width="60"><pre><code data-lang="mermaid">flowchart LR\n  A --&gt; B</code></pre><figcaption>작게</figcaption></figure>',
  "WaveDrom 레지스터 다이어그램": '<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{reg: [\n  {name: \'EN\', bits: 1},\n  {bits: 7},\n]}</code></pre><figcaption>제어 레지스터</figcaption></figure>',
  "캡션 없는 다이어그램": '<p>위</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">sequenceDiagram\n  M-&gt;&gt;S: 요청</code></pre></figure><p>아래</p>',
  "나란히 놓은 이미지": '<div data-figgroup="2"><figure data-img="img_0123456789ab"><img src="../../assets/img_0123456789ab/composite.png" width="820" height="460"><figcaption>수정 전</figcaption></figure><figure data-img="img_0123456789cd"><img src="../../assets/img_0123456789cd/composite.png" width="820" height="460"><figcaption>수정 후</figcaption></figure></div>',
  "접기 글": '<details><summary>빌드 로그</summary><pre><code data-lang="text">make all</code></pre><p>끝</p></details>',
  "접기 글 안 접기 글": "<details><summary>바깥</summary><p>a</p><details><summary>안쪽</summary><ul><li>b</li></ul></details></details>",
  "제목이 빈 접기 글": "<details><summary></summary><p>내용</p></details>",
  "목록에 없는 언어는 그대로": '<pre><code data-lang="zig">const x = 1;</code></pre>',
};

describe("저장 형식 왕복", () => {
  for (const [name, body] of Object.entries(CASES)) {
    it(name, () => {
      expect(roundTrip(body)).toBe(normalized(body));
    });
  }

  it("허용 밖 요소는 편집기에 들어오지 않는다", () => {
    editor = new Editor({ extensions: editorExtensions(), content: "<h1>큰 제목</h1><p>본문<img src='x.png'></p>" });
    const stored = editorToStoredHtml(editor.getHTML());
    expect(stored).not.toContain("<h1");
    expect(stored).not.toContain("<img");
    expect(normalizeDocument(`${ARTICLE}<h1>제목</h1>${stored}</article>`).ok).toBe(true);
  });

  it("웹에서 붙인 상대 주소 링크는 글자로 들어온다(파일 링크는 data-file 이 있어야 한다)", () => {
    editor = new Editor({ extensions: editorExtensions(), content: '<p><a href="/docs/page">상대</a> <a href="https://a.com">바깥</a></p>' });
    const stored = editorToStoredHtml(editor.getHTML());
    expect(stored).not.toContain('href="/docs/page"');
    expect(stored).toContain('href="https://a.com"');
    expect(normalizeDocument(`${ARTICLE}<h1>제목</h1>${stored}</article>`).ok).toBe(true);
  });

  it("체크 여부가 빠진 항목은 체크 안 됨으로 연다", () => {
    expect(storedToEditorHtml('<ul><li data-checked="true">가</li><li>나</li></ul>')).toContain(
      '<li data-type="taskItem" data-checked="false"><p>나</p></li>',
    );
  });
});

describe("노트 문서 나누기", () => {
  it("제목과 본문을 나누고 다시 합친다", () => {
    const html = `<!-- devnote v1 -->\n${ARTICLE}\n  <h1>WSL2 세팅</h1>\n  <p>본문</p>\n</article>\n`;
    const note = parseNoteDocument(html);
    expect(note?.title).toBe("WSL2 세팅");
    if (note === null) return;
    expect(normalizeDocument(composeNoteDocument(note, note.bodyHtml))).toEqual(normalizeDocument(html));
  });
});
