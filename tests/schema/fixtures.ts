/** 허용된 모든 요소를 한 번씩 쓰는 문서 */
export const FULL_DOCUMENT = `<!-- devnote v1 -->
<article data-id="n_7f3a9c1b2d4e" data-created="2026-11-28T10:12:00+09:00" data-updated="2026-11-28T11:00:00+09:00">
  <h1>WSL2 세팅</h1>
  <h2>1. 사전 조건</h2>
  <ul>
    <li>Windows 11 22H2 이상</li>
    <li data-checked="false">Hyper-V 활성화</li>
  </ul>
  <ol>
    <li>첫째
      <ul>
        <li>중첩 항목</li>
      </ul>
    </li>
  </ol>
  <p><mark data-color="yellow">중요:</mark> <strong>Hyper-V</strong> 를 <em>먼저</em> <u>켜고</u> <s>끄지 말고</s> <code>wsl --install</code> 로<br>진행한다<sup data-fn="1">1</sup>.</p>
  <p><span style="color: #c00000; font-size: 14px">주의</span> · <a href="note://n_1f82b0a4c6d8">Docker 데스크톱</a> · <a href="https://learn.microsoft.com">공식 문서</a></p>
  <blockquote>
    <p>인용된 문장</p>
  </blockquote>
  <pre><code data-lang="powershell">wsl --install -d Ubuntu-24.04
wsl --set-default-version 2</code></pre>
  <h3>1.1 전류 계산</h3>
  <h4>참고</h4>
  <p>전류는 <span data-math="I = V/R"></span> 로 구한다.</p>
  <div data-math="P_{avg} = \\frac{1}{T}\\int_0^T v(t)i(t)\\,dt"></div>
  <div data-callout="warn">
    <p>재부팅이 필요하다</p>
  </div>
  <table>
    <thead>
      <tr><th>항목</th><th>값</th></tr>
    </thead>
    <tbody>
      <tr><td>기본 버전</td><td>2</td></tr>
    </tbody>
  </table>
  <figure data-img="img_a1b2c3d4e5f6">
    <img src="../../assets/img_a1b2c3d4e5f6/composite.png" width="820" height="460">
    <figcaption>기능 체크 화면</figcaption>
  </figure>
  <div data-figgroup="2">
    <figure data-img="img_111111111111">
      <img src="../../assets/img_111111111111/composite.png" width="820" height="460">
      <figcaption>수정 전</figcaption>
    </figure>
    <figure data-img="img_222222222222">
      <img src="../../assets/img_222222222222/composite.png" width="820" height="460">
      <figcaption>수정 후</figcaption>
    </figure>
  </div>
  <hr>
  <section data-footnotes>
    <ol>
      <li id="fn-1">TW8819 데이터시트 Rev 1.2, 섹션 9.3</li>
    </ol>
  </section>
</article>
`;

export const VALID_NOTE_ID = "n_000000000000";

/** 최소 유효 문서에 본문을 끼운다. */
export function documentWith(body: string): string {
  return `<article data-id="${VALID_NOTE_ID}"><h1>제목</h1>${body}</article>`;
}
