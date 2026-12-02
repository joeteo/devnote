/**
 * 내보내기 기준 노트. 저장 형식의 모든 요소를 담는다.
 * 편집기 화면과 내보낸 결과를 견주는 회귀 비교 기준이다(설계서 10절).
 */
export const REFERENCE_NOTE_ID = "n_0123456789ab";
export const REFERENCE_LINKED_ID = "n_aaaaaaaaaaaa";

export function referenceNoteHtml(imageId: string, pairIds: readonly [string, string] = [imageId, imageId]): string {
  return [
    "<!-- devnote v1 -->",
    `<article data-id="${REFERENCE_NOTE_ID}">`,
    "<h1>내보내기 기준 노트</h1>",
    '<p>본문에 <strong>굵게</strong>, <em>기울임</em>, <u>밑줄</u>, <s>취소선</s>, <code>inline_code()</code>, <mark data-color="yellow">형광</mark>, <mark data-color="green">초록 형광</mark>, <span style="color: #e03131">빨간 글자</span>를 섞는다. 링크는 <a href="https://example.com">바깥 링크</a>와 <a href="note://' + REFERENCE_LINKED_ID + '">다른 노트</a>.</p>',
    "<h2>1. 목록</h2>",
    "<ul><li>하나<ul><li>안쪽 항목</li></ul></li><li>둘</li></ul>",
    "<ol><li>첫째</li><li>둘째</li></ol>",
    '<ul><li data-checked="true">끝낸 일</li><li data-checked="false">할 일</li></ul>',
    "<h3>1.1 인용과 구분선</h3>",
    "<blockquote><p>인용한 문단이다.</p></blockquote>",
    "<hr>",
    '<h2 data-align="center">2. 코드</h2>',
    '<pre><code data-lang="c">int main(void) {\n    return 0; // 한글 주석\n}</code></pre>',
    '<div data-callout="info"><p>정보 콜아웃</p></div>',
    '<div data-callout="warn"><p>주의 콜아웃</p></div>',
    "<h4>2.1 세 번째 단계 제목</h4>",
    '<p data-align="right">오른쪽 정렬 문단</p>',
    "<h2>3. 표</h2>",
    '<table><thead><tr><th data-width="40">이름</th><th data-align="center" data-width="60">값</th></tr></thead><tbody><tr><td data-valign="middle" data-bg="yellow" data-width="40">전압</td><td data-align="right" data-valign="bottom" data-width="60">3.3V</td></tr><tr><td colspan="2" data-width="40,60">병합한 칸</td></tr></tbody></table>',
    "<h2>4. 수식·각주·이미지</h2>",
    '<p>전류는 <span data-math="I = V/R"></span> 로 구한다<sup data-fn="1">1</sup>.</p>',
    '<div data-math="P = \\frac{1}{T}\\int_0^T v(t)i(t)\\,dt"></div>',
    `<figure data-img="${imageId}" data-width="60"><img src="../assets/${imageId}/composite.png" width="640" height="360"><figcaption>이미지 캡션</figcaption></figure>`,
    `<div data-figgroup="2"><figure data-img="${pairIds[0]}"><img src="../assets/${pairIds[0]}/composite.png" width="640" height="360"><figcaption>수정 전</figcaption></figure><figure data-img="${pairIds[1]}"><img src="../assets/${pairIds[1]}/composite.png" width="640" height="360"><figcaption>수정 후</figcaption></figure></div>`,
    '<section data-footnotes><ol><li id="fn-1">TW8819 데이터시트 9.3절</li></ol></section>',
    "</article>",
    "",
  ].join("\n");
}
