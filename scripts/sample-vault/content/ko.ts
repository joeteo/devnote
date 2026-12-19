/** 한국어 샘플 노트 */
import { sampleCanvas } from "./canvas.js";
import type { SampleContent } from "./types.js";

const MAIN = String.raw`<div data-callout="summary"><p>DevNote는 개발자를 위한 로컬 노트 앱입니다. 노트는 이 PC의 폴더에 HTML 파일로 저장되고, AI 연결·업데이트·동기화 말고는 인터넷 없이 모든 기능이 동작합니다. 이 노트는 기능을 실제로 써 둔 예시입니다. 마음껏 고쳐 보고, 다 보면 지워도 됩니다.</p></div>
<h2>먼저 해 볼 것</h2>
<ul><li data-checked="false">빈 줄에서 <code>/</code>를 쳐서 블록 메뉴 열기 — 표·코드·다이어그램·캔버스·수식·콜아웃을 넣습니다</li><li data-checked="false">아래 <strong>이미지를 두 번 눌러</strong> 이미지 편집기 열기</li><li data-checked="false"><code>Ctrl+P</code>로 노트 빨리 열기, <code>Ctrl+Shift+P</code>로 모든 명령 찾기</li><li data-checked="true">DevNote 설치하기</li></ul>
<p>macOS에서는 <code>Ctrl</code> 대신 <code>⌘</code>를 누릅니다. 모든 단축키는 <code>Ctrl+/</code>로 볼 수 있습니다.</p>
<h2>글 쓰기</h2>
<p><strong>굵게</strong>, <em>기울임</em>, <u>밑줄</u>, <s>취소선</s>, <code>인라인 코드</code>, <mark data-color="yellow">형광</mark>, <span style="color: #c00000">글자색</span>, 위첨자 2<sup>10</sup>, 아래첨자 f<sub>PCLK2</sub>. 글을 고르면 위 툴바에서 바꿉니다.</p>
<p>마크다운처럼 쳐도 됩니다. 줄 맨 앞에 <code># </code>는 제목, <code>- </code>는 목록, <code>- [ ] </code>는 할 일, <code>&gt; </code>는 인용, <code>&#96;&#96;&#96;</code>는 코드블록이 됩니다. 문장 안에서는 <code>**굵게**</code>, <code>&#96;코드&#96;</code>, <code>==형광==</code>이 바로 바뀝니다. AI 답변 같은 마크다운을 붙여 넣어도 서식으로 바뀝니다.</p>
<h3>콜아웃</h3>
<div data-callout="tip"><p>왼쪽 아이콘을 누르면 콜아웃 종류(정보·요약·팁·중요·주의·경고)를 바꿉니다.</p></div>
<div data-callout="warn"><p>노트 파일을 다른 프로그램으로 직접 고치면 앱이 읽지 못하는 부분이 생길 수 있습니다. 고칠 때는 DevNote에서 고칩니다.</p></div>
<h3>접기 글</h3>
<details><summary>보드 설정값 — 앞의 ▸를 눌러 펼칩니다</summary><ul><li>HSE 8 MHz, SYSCLK 84 MHz</li><li>USART2 115200 8N1</li><li>I²C1 400 kHz</li></ul></details>
<h3>버튼 링크와 내 기호</h3>
<p><a href="note://__LINKED_ID__" data-button>노트 링크와 백링크</a><a href="https://devnote-app.pages.dev/ko/" data-button="soft-green">DevNote 사이트</a></p>
<p>링크를 우클릭해 버튼으로 바꾸고 모양과 색을 고릅니다. 툴바의 <strong>Ω</strong>를 누르면 <strong>내 기호</strong> 창이 열려 → ± ° Ω µ ✓ 같은 기호를 바로 넣습니다.</p>
<h3>페이지 나누기</h3>
<p>PDF로 낼 노트는 트리에서 우클릭해 <strong>페이지 구분 표시</strong>를 켜고 <code>Ctrl+Enter</code>로 쪽을 나눕니다. 아래 이중선 뒤는 PDF에서 새 쪽으로 넘어갑니다.</p>
<div data-page-break></div>
<h3>코드블록</h3>
<pre><code data-lang="c">/* 링 버퍼에 한 바이트를 넣는다. 가득 차면 false */
bool ring_put(ring_t *r, uint8_t byte)
{
    uint16_t next = (r-&gt;head + 1) % RING_SIZE;
    if (next == r-&gt;tail) {
        return false;
    }
    r-&gt;buf[r-&gt;head] = byte;
    r-&gt;head = next;
    return true;
}</code></pre>
<p>언어에 맞게 색이 칠해집니다. 오른쪽 위에서 언어를 고르거나 복사하고, <code>Ctrl+Alt+L</code>로 언어 목록을 엽니다.</p>
<h3>표</h3>
<table><thead><tr><th data-width="55">하는 일</th><th data-width="45">단축키</th></tr></thead><tbody><tr><td>노트 빨리 열기</td><td><code>Ctrl+P</code></td></tr><tr><td>모든 명령 찾기</td><td><code>Ctrl+Shift+P</code></td></tr><tr><td>모든 노트에서 찾기</td><td><code>Ctrl+Shift+F</code></td></tr><tr><td>노트 안 찾기 · 바꾸기</td><td><code>Ctrl+F</code> · <code>Ctrl+H</code></td></tr><tr><td>링크 걸기</td><td><code>Ctrl+K</code></td></tr><tr><td>마크다운으로 복사</td><td><code>Ctrl+Shift+C</code></td></tr><tr><td>뒤로 · 앞으로</td><td><code>Alt+←</code> · <code>Alt+→</code></td></tr></tbody></table>
<p>칸을 우클릭하면 행·열 추가, 병합, 정렬, 배경색을 고릅니다.</p>
<p>칸에 <code>=</code>로 시작하는 식을 쓰면 계산합니다. 16진수·비트 연산·<code>SUM</code>을 쓰고, 칸을 고치면 다시 계산합니다. 칸에 들어가면 식이 보입니다.</p>
<table><thead><tr><th>레지스터</th><th>오프셋</th><th>주소</th><th>크기</th></tr></thead><tbody><tr><td>SR</td><td>0x00</td><td data-formula="=0x40011000+B2" data-hex="on">0x40011000</td><td>4</td></tr><tr><td>DR</td><td>0x04</td><td data-formula="=0x40011000+B3" data-hex="on">0x40011004</td><td>4</td></tr><tr><td>BRR</td><td>0x08</td><td data-formula="=0x40011000+B4" data-hex="on">0x40011008</td><td>4</td></tr><tr><td>합계</td><td></td><td></td><td data-formula="=SUM(D2:D4)">12</td></tr></tbody></table>
<h3>수식과 각주</h3>
<p>문장 안 수식 <span data-math="V = IR"></span>은 <code>$…$</code>, 블록 수식은 <code>$$</code>로 씁니다.</p>
<div data-math="\\text{baud} = \\frac{f_{PCLK}}{16 \\times \\text{USARTDIV}}"></div>
<p>출처나 덧붙일 말은 각주로 답니다<sup data-fn="1">1</sup>. 각주 번호에 마우스를 올리면 내용이 보입니다.</p>
<h2>그림</h2>
<h3>이미지</h3>
<p>캡처를 <code>Ctrl+V</code>로 붙여 넣고, 두 번 눌러 상자·화살표·번호·글·모자이크를 그립니다. 원본은 그대로 남아 언제든 다시 고치고, 그린 표시는 AI도 읽고 고칩니다. 모서리를 끌면 크기가 바뀌고, 다른 이미지 옆에 끌어 놓으면 나란히 놓입니다.</p>
__FIGURE__
<ol><li>트리 — 폴더와 노트. 끌어서 옮기고, 우클릭으로 만들기·내보내기·버전 기록</li><li>툴바 — 글자 모양과 블록 넣기</li><li>본문 — 이 노트처럼 쓰는 곳</li></ol>
<h3>캔버스</h3>
<p>빈 판에 도형·화살표·글로 구성도를 그립니다. 도형을 옮기면 이어진 화살표가 따라오고, 사진을 넣어 배경을 지울 수도 있습니다. 두 번 눌러 고칩니다.</p>
<p>__CANVAS__</p>
<h3>다이어그램</h3>
<p>다이어그램은 Mermaid·WaveDrom 코드로 저장되어 AI도 읽고 고칠 수 있습니다. 두 번 눌러 그림 위에서 도형을 고치고 잇습니다.</p>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  power[전원 켜짐] --&gt; clock[클럭 설정]
  clock --&gt; check{설정 파일 있음?}
  check --&gt;|예| load[설정 읽기]
  check --&gt;|아니오| fallback[기본값 쓰기]
  load --&gt; loop[메인 루프]
  fallback --&gt; loop
  style loop fill:#DCFCE7,stroke:#22C55E</code></pre><figcaption>흐름도 — 부팅 순서</figcaption></figure>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">sequenceDiagram
  participant host as PC
  participant mcu as MCU
  host-&gt;&gt;mcu: 상태 요청
  mcu--&gt;&gt;host: 상태 응답
  loop 1초마다
    host-&gt;&gt;mcu: 하트비트
  end</code></pre><figcaption>시퀀스 — PC와 MCU의 주고받기</figcaption></figure>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">packet
  0-7: "STX"
  8-15: "길이"
  16-47: "데이터"
  48-63: "CRC16"</code></pre><figcaption>패킷 — UART 프레임</figcaption></figure>
<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{reg: [{name: 'EN', bits: 1, attr: 'RW'}, {name: 'MODE', bits: 2, attr: 'RW'}, {bits: 5}, {name: 'PRESC', bits: 8, attr: 'RW'}]}</code></pre><figcaption>레지스터 — CTRL 비트</figcaption></figure>
<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{signal: [{name: 'CLK', wave: 'p.......'}, {name: 'nCS', wave: '10.....1'}, {name: 'MOSI', wave: 'x34..x..', data: ['CMD', 'ADDR']}, {name: 'MISO', wave: 'x....5x.', data: ['DATA']}]}</code></pre><figcaption>타이밍 — SPI 읽기</figcaption></figure>
<h2>찾기와 연결</h2>
<ul><li>다른 노트를 가리키려면 <code>[[</code>를 치고 이름을 찾습니다. 예: <a href="note://__LINKED_ID__">노트 링크와 백링크</a>. <code>Ctrl+클릭</code>으로 엽니다.</li><li><code>Ctrl+Shift+F</code>는 모든 노트의 제목·본문·코드·캡션을 찾습니다.</li><li>오른쪽 목차는 지금 읽는 곳을 따라갑니다. 누르면 그 제목으로 갑니다.</li></ul>
<h2>저장과 기록</h2>
<ul><li>쓰는 대로 저장됩니다. 저장 단추는 없습니다.</li><li>트리에서 노트를 우클릭하고 <strong>버전 기록</strong>을 고르면 예전 내용을 보고 되돌립니다.</li><li>지운 노트는 휴지통에 30일 동안 남습니다.</li><li>우클릭 <strong>내보내기…</strong>로 HTML · PDF · 마크다운 파일을 만듭니다.</li></ul>
<h2>AI와 함께 쓰기</h2>
<p>설정 → <strong>MCP</strong>에서 Claude Code를 연결하면 AI가 노트를 찾고, 읽고, 쓰고, 다이어그램·캔버스·이미지 표시를 고칩니다. 트리나 그림을 우클릭해 복사한 <code>제목 (n_…)</code>을 붙여 넣으면 AI가 그 노트를 찾습니다. AI가 고친 것은 버전 기록에 <strong>AI</strong>로 남아 되돌릴 수 있습니다.</p>
<section data-footnotes><ol><li id="fn-1">노트는 Vault 폴더의 <code>notes</code> 아래에 트리와 같은 폴더 구조로 저장됩니다. 설정 → 일반에서 Vault 폴더를 열어 볼 수 있습니다.</li></ol></section>`;

const LINKED = String.raw`<p>이 노트는 <a href="note://__MAIN_ID__">DevNote 둘러보기</a>에서 링크한 노트입니다.</p>
<p>맨 아래 <strong>이 노트를 참조하는 노트</strong>에 링크를 건 노트가 저절로 보입니다(백링크).</p>
<ul><li>링크에 마우스를 올리면 그 노트 앞부분을 미리 봅니다.</li><li>노트 이름을 바꾸거나 다른 폴더로 옮겨도 링크는 끊기지 않습니다.</li><li>가리키는 노트를 지우면 링크에 취소선이 그어집니다.</li></ul>`;

export const ko: SampleContent = {
  folder: "시작하기",
  mainTitle: "DevNote 둘러보기",
  linkedTitle: "노트 링크와 백링크",
  figureCaption: "DevNote 화면 — 이미지 편집기로 상자와 번호를 그려 넣었다",
  canvas: sampleCanvas("센서 노드 구성", { mcu: "MCU", sensor: "온습도 센서", radio: "BLE 모듈", battery: "배터리", flash: "SPI 플래시" }),
  main: MAIN,
  linked: LINKED,
};
