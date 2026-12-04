/**
 * AI 에게 주는 안내(설계서 11.5절). INSTRUCTIONS 는 세션을 열 때 읽히는 짧은 안내(4,096자 안),
 * STYLE_GUIDE 는 get_style_guide 가 돌려주는 형식·작성 규칙 전문이다.
 */

export const INSTRUCTIONS = `DevNote 는 사용자 PC 의 개발 노트 앱입니다. 이 서버로 노트를 찾고, 읽고, 만들고, 고치고, 내보냅니다.

- 노트는 Vault 폴더의 HTML 파일이지만 파일을 직접 읽거나 고치지 말고 반드시 이 서버의 도구를 씁니다. 직접 고친 파일은 앱이 읽지 못하는 부분이 생길 수 있습니다.
- 사용자는 앱에서 우클릭으로 복사한 것을 붙여 넣어 가리킵니다. 노트는 "제목 (n_…)", 그림·다이어그램은 "캡션 (img_…)"·"캡션 (dg_…)" 처럼 괄호 안이 ID 이고, 폴더는 "펌웨어/드라이버" 같은 경로입니다. ID 를 받으면 find 로 무엇이고 어디 있는지 먼저 확인합니다.
- "이 노트 아래에 만들어 줘", "맨 앞으로 옮겨 줘" 같은 자리는 create_note·move_note·create_folder·move_folder 의 before·after(기준 노트 ID 나 폴더 경로)와 at(first·last)으로 정합니다.
- ID 없이 노트 이름이나 내용으로 말하면 search_notes·get_tree 로 찾고, 후보가 여럿이면 사용자에게 어느 것인지 묻습니다.
- 노트를 만들거나 크게 고치기 전에 get_style_guide 를 한 번 읽습니다. 저장은 앱의 형식 검사를 지나며, 틀리면 고칠 곳이 돌아오니 그대로 고쳐 다시 보냅니다.
- 일부만 고칠 때는 edit_note, 다이어그램 코드는 edit_diagram 을 씁니다. 다이어그램은 Mermaid 코드이고 종류(흐름도·시퀀스·상태도·클래스도 등)는 가리지 않습니다.
- 다른 문서(docx·pdf·md 등)를 노트로 옮길 때는 그 문서를 읽어 DevNote 형식의 본문으로 바꿔 create_note 로 만들고, 그림은 import_image 로 넣습니다.
- HTML·PDF·마크다운 파일은 export_notes 로 앱과 똑같이 내보냅니다. PPT·Word 같은 다른 형식은 export_note_for_ai 의 재료(이미지 파일 경로 포함)로 만듭니다.
- 지우기(delete_note·delete_folder)는 사용자가 지우라고 했을 때만 씁니다. 지운 것은 DevNote 휴지통으로 가서 30일 동안 앱에서 되살릴 수 있습니다.
- 노트를 고치면 고치기 전과 뒤가 앱의 버전 기록에 "AI" 로 남아 사용자가 되돌릴 수 있습니다.`;

export const STYLE_GUIDE = `# DevNote 노트 형식과 작성 규칙

## 1. 본문 HTML 형식

노트 = 제목(rename_note 로 바꾼다) + 본문. 도구가 주고받는 것은 본문 HTML 이고, 아래 요소만 쓸 수 있다.
class·id·style(아래 span 말고)·script·div(아래 data-* 말고)·h1·h5·h6·img(figure 밖) 는 거부된다.

### 블록
- 제목: <h2>제목 1</h2> <h3>제목 2</h3> <h4>제목 3</h4>. 본문에 h1 은 쓰지 않는다(노트 제목이다). 단계를 건너뛰지 않는다.
- 문단: <p>글</p>. 가운데·오른쪽 정렬은 <p data-align="center">(h2~h4 도 같다).
- 목록: <ul><li>항목</li></ul>, <ol><li>항목</li></ol>. 중첩은 li 안에 ul/ol. 체크 목록은 <ul><li data-checked="false">할 일</li></ul>(끝난 것은 "true").
- 인용: <blockquote><p>인용</p></blockquote>
- 코드: <pre><code data-lang="c">int x;</code></pre>. 언어는 늘 적는다(c, cpp, python, bash, powershell, json, yaml, rust, typescript, makefile, plaintext 등 소문자). 코드 안 <·>·& 는 &lt; &gt; &amp; 로 쓴다.
- 표: <table><thead><tr><th>머리</th></tr></thead><tbody><tr><td>값</td></tr></tbody></table>. 칸 속성: colspan·rowspan, data-align="center|right", data-valign="middle|bottom", data-bg(형광 11색), data-width(열 너비 %, 첫 행 칸마다 정수, 합 100).
- 이미지: import_image 가 돌려준 <figure data-img="img_…"><img src="" width=".." height=".."><figcaption>캡션</figcaption></figure> 를 그대로 넣는다. 나란히 2~3장은 <div data-figgroup="2">figure 둘</div>.
- 다이어그램: <figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  A[시작] --> B[끝]</code></pre><figcaption>캡션</figcaption></figure>. 새 다이어그램에는 data-id 를 쓰지 않는다(앱이 dg_… 를 준다). 코드 안 > 는 &gt; 로 쓴다.
- 콜아웃: <div data-callout="info"><p>내용</p></div>. 종류: info(정보), summary(요약), tip(팁), important(중요), warn(주의), danger(경고).
- 수식 블록: <div data-math="E = mc^2"></div>(LaTeX, 내용은 비운다).
- 구분선: <hr>
- 각주: 본문에 <sup data-fn="1">1</sup>, 문서 끝에 <section data-footnotes><ol><li id="fn-1">출처</li></ol></section>. 번호는 앱이 다시 매긴다.

### 인라인(문단·제목·칸·캡션 안)
<strong> <em> <u> <s> <code> <br>, 위첨자 <sup>·아래첨자 <sub>(2<sup>10</sup>, f<sub>PCLK2</sub>), 링크 <a href="https://…">(http·https·mailto), 다른 노트 링크 <a href="note://n_…">노트 제목</a>,
형광 <mark data-color="yellow">(gray, brown, red, orange, yellow, lime, green, teal, blue, purple, pink),
글자색·크기 <span style="color: #c00000">(color, font-size 만), 인라인 수식 <span data-math="I = V/R"></span>.

## 2. 작성 규칙(기술 문서)
- 개조식 우선. 긴 서술보다 목록·표로 정리한다.
- 제목 계층: 큰 주제는 제목 1(h2), 그 아래 제목 2(h3), 제목 3(h4)까지.
- 콜아웃은 정말 눈에 띄어야 할 것만: 주의·경고는 사고를 막는 내용, 팁은 지름길, 요약은 맨 앞 한 상자.
- 형광은 한 문단에 한두 곳까지. 문장 전체를 칠하지 않는다.
- 코드블록은 언어를 늘 적고, 명령어·레지스터 이름·경로는 인라인 <code>.
- 이미지에는 캡션을 단다(무엇을 보여 주는지 한 줄).
- 출처는 각주로.

## 3. 다이어그램 규칙(Mermaid)
- 앱 화면에서 그림으로 편집되는 것은 흐름도(flowchart)·시퀀스(sequenceDiagram)다. 다른 종류도 그려지며, 사용자는 앱의 [코드] 칸으로 고친다.
- 흐름도 방향은 위→아래 TD, 왼쪽→오른쪽 LR. 도형 id 는 영문(A, init, rx_done), 보이는 글은 [ ] 안에 한국어로.
- 강조는 style 줄 한 줄, 6색 중에서: style A fill:#FEF9C3,stroke:#EAB308(노랑) / #DCFCE7,#22C55E(초록) / #FEE2E2,#EF4444(빨강) / #FFEDD5,#F97316(주황) / #F3E8FF,#A855F7(보라) / #F1F5F9,#94A3B8(회색).
- 하드웨어 블록도는 흐름도 + subgraph 묶음으로. 메모리 맵·레지스터 비트 배치는 다이어그램 대신 표로.
- 상태도는 stateDiagram-v2, 상태 id 는 영문이고 보이는 이름은 state "대기" as Idle 처럼. 방향은 direction TB(위→아래)를 기본으로 한다. LR 은 가로로 길어져 글자가 작아진다. TD 를 쓰면 상자로 그린다.
- 시퀀스의 반복·조건(loop·alt/else·opt·par), 활성화 막대, 참여자 묶음(box)은 코드로 쓴다.

## 4. 내보내기
- HTML·PDF·마크다운: export_notes(앱의 내보내기와 같은 결과).
- PPT·Word 등: export_note_for_ai 로 재료(outline·blocks·이미지 path)를 받아 만든다.
`;
