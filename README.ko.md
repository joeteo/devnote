<p align="center"><img src="resources/icon.png" width="96" alt="DevNote 아이콘"></p>

<h1 align="center">DevNote</h1>

<p align="center"><b>개발자를 위한 로컬 노트 앱</b><br>노트는 내 PC의 폴더에 HTML 파일로 저장되고, AI 연결·업데이트·동기화 말고는 인터넷 없이 모든 기능이 동작한다.</p>

<p align="center"><b>Claude Code·Codex 같은 AI 도구를 MCP로 연결하면 AI가 노트를 직접 만들고, 찾고, 고친다</b> — <a href="#ai와-함께-쓰기-mcp">연결하는 법</a></p>

<p align="center"><a href="https://devnote-app.pages.dev"><b>웹사이트</b></a> · <a href="https://github.com/joeteo/devnote/releases/latest"><b>내려받기</b></a></p>

<p align="center"><a href="README.md">English</a> | <b>한국어</b></p>

<p align="center"><img src="docs/images/ko/hero.gif" alt="DevNote 실제 화면: 노트 쓰기, AI가 아키텍처 그리기, AI가 데이터시트 그림에 표시하기, 흐름도 고치기, 버전 비교하기" width="900"></p>

## 무엇을 할 수 있나

- **AI가 아키텍처를 그리고, 사람이 이어서 고친다** — 저장소나 문서를 분석해 달라고 하면 AI가 묶음과 색 화살표가 있는 블록도를 노트에 그린다. 블록을 끌어 옮기면 연결선이 붙은 채로 따라온다. 사람이 고친 그림을 AI가 다시 읽고 이어서 고친다: "Wi-Fi 빼고 LoRa로 바꿔 줘"
- **AI가 그림을 찾아, 중요한 곳을 짚어 둔다** — 데이터시트 도표든 PC의 캡처든, AI가 노트에 넣고 자르고 박스·화살표·번호를 그린다. 표시는 그림에 굳지 않아 사람이 옮기고, 색을 바꾸고, 지운다. "3번 지워 줘"처럼 AI도 표시를 다시 읽고 고친다. 원본 그림은 그대로 남는다
- **다이어그램을 그림 위에서 바로 고친다** — Mermaid·WaveDrom 코드로 쓰는 다이어그램을 그림을 눌러 고치고, 코드도 함께 바뀐다
  - 흐름도·시퀀스: 글자 고치기, 도형·메시지 넣기, 화살표 잇기
  - 패킷·레지스터: 필드 창으로 이름·크기·비트 자리 고치기
  - 타이밍: 파형은 코드로 쓰고, 신호 이름·데이터 글자는 그림에서 고치기
  - 코드로 저장되어 AI도 읽고 고친다
- **노트 안 표에서 바로 계산한다** — `=SUM(D2:D9)`, `=0x40|B3`처럼 16진수와 비트 연산을 쓴다. 칸을 고치면 그 표의 식을 모두 다시 계산한다. 16진수 서식, 조건부 색, 아래로 채우기, 정렬
- **바뀐 곳을 diff로 확인한다** — 버전을 고르면 그 버전에서 바뀐 곳이 보인다. 지운 줄은 분홍, 더한 줄은 초록이다. 마음에 들지 않으면 그 버전으로 되돌린다. 버전마다 나·AI·외부 프로그램 중 누가 고쳤는지 보인다
- **AI가 노트를 직접 다룬다** — MCP로 Claude Code·Codex 같은 AI 도구를 연결하면 "이 노트 아래에 RS-485 노트 만들어 줘", "이 문서를 DevNote 노트로 옮겨 줘", "부팅 흐름 다이어그램 고쳐 줘" 처럼 말로 노트를 만들고, 찾고, 고친다
  - 저장할 때 앱과 같은 형식 검사를 거쳐, AI가 쓴 노트도 앱에서 깨지지 않는다
  - AI가 찾거나 읽은 노트만 그 AI 서비스로 전송된다. AI에게 숨긴 노트는 AI의 노트 목록과 검색에 나오지 않는다
- **마크다운처럼 쓰는 WYSIWYG 편집기** — `#`·`-`·`- [ ]`·`` ``` ``·`**굵게**`·`==형광==`·`$수식$`처럼 치면 바로 서식이 되고 기호는 남지 않는다. AI 답변처럼 마크다운으로 된 글을 붙여 넣어도 서식으로 바뀐다. 여기에 마크다운에는 없는 서식도 함께 쓸 수 있다
  - 표: 칸 병합, 칸 배경색, 칸마다 가로·세로 정렬, 열 너비
  - 글: 글자색, 위첨자·아래첨자, 문단 정렬
  - 그림: 캡션, 크기 조절, 나란히 놓기
- **노트는 내 폴더에 파일로 남는다** — 서버도 계정도 없다. 노트는 내가 고른 폴더에 형식이 공개된 HTML 파일로 저장된다. 폴더째 복사하면 백업이고, AI 연결·업데이트·동기화 말고는 인터넷 없이 모든 기능이 동작한다
- **문서처럼 쓰고, 문서로 내보낸다** — 폭이 정해진 본문에 위에서 아래로 쓴다. 쓰는 동안 PDF 쪽이 어디서 넘어가는지 보이고, 원하는 자리에서 새 쪽을 시작하고, 넓은 노트는 가로 페이지로 바꾼다. 화면에 보이는 그대로 한 파일짜리 HTML·PDF(목차·쪽 번호)로 내보내 공유하고 출력한다

## 그 밖에

- **캡처에 표시하기** — `Ctrl+V`로 붙인 캡처에 상자·화살표·번호·글·형광펜·모자이크·블러를 그린다. 원본이 남아 언제든 다시 열어 표시를 고친다
- **캔버스** — 빈 판에 도형·화살표·글로 구성도를 그린다. 도형을 옮기면 이어진 화살표가 따라온다
- **쓰기** — 콜아웃, 접기 글, 버튼 링크, 내 기호, 각주, 수식, 문법 하이라이팅과 복사 단추가 있는 코드블록
- **정리** — 끌어서 순서 정하기, 폴더 안 목록이 붙는 폴더 노트, 즐겨찾기, 두 노트를 나란히 여는 분할 보기
- **찾기와 연결** — 모든 노트의 제목·본문·코드·캡션 검색, `[[` 노트 링크와 백링크, 빠른 열기(`Ctrl+P`)와 명령 팔레트(`Ctrl+Shift+P`)
- **안전** — 자동 저장, 30일 휴지통

처음 Vault를 만들면 기능을 실제로 써 둔 샘플 노트 **「DevNote 둘러보기」**가 함께 생긴다.

| AI가 아키텍처 그리기 |
|---|
| <img src="docs/images/ko/ai-diagram.gif" alt="Claude Code에 저장소 아키텍처를 부탁하면 노트에 블록도가 생기고, 사람이 블록을 옮긴 뒤 AI가 Wi-Fi를 LoRa로 바꾼다"> |

| AI가 그림에 표시하기 |
|---|
| <img src="docs/images/ko/ai-image-marks.gif" alt="AI가 데이터시트 그림을 노트에 넣고 클럭 경로에 박스와 번호를 그린다. 사람이 박스를 옮기고, AI가 3번을 지운다"> |

| 다이어그램 편집 |
|---|
| <img src="docs/images/ko/diagram.gif" alt="흐름도의 상자 글자를 고치고 강조 색을 칠한 뒤, 코드에 단계를 더하면 그림이 따라 바뀐다"> |

| 표 수식 |
|---|
| <img src="docs/images/ko/table-formula.gif" alt="레지스터 표에 16진수 주소 식을 아래로 채우고, 크기를 고치면 SUM이 다시 계산된다"> |

| 캡처에 표시하기 |
|---|
| <img src="docs/images/ko/image-editor.gif" alt="노트에 붙인 캡처에 상자·글·화살표·번호·형광펜·모자이크를 그리고 노트로 돌아온다"> |

| `/` 메뉴로 블록 넣기 |
|---|
| <img src="docs/images/ko/slash-menu.gif" alt="/ 메뉴로 표 넣기"> |

## 설치

[Releases](https://github.com/joeteo/devnote/releases/latest)에서 OS에 맞는 파일을 받아 실행한다.

| OS | 파일 |
|---|---|
| Windows 10·11 | `DevNote-<버전>-windows-x64-setup.exe` |
| macOS (Apple 실리콘) | `DevNote-<버전>-macos-arm64.dmg` |
| macOS (Intel) | `DevNote-<버전>-macos-x64.dmg` |
| Linux | `DevNote-<버전>-linux-x86_64.AppImage` 또는 `DevNote-<버전>-linux-amd64.deb` |

Windows 설치 파일은 시작할 때 언어(English · 한국어)를 묻고, DevNote도 그 언어로 뜬다. 나중에 설정 → 일반에서 바꿀 수 있다.

DevNote는 코드 서명을 하지 않아 처음 실행할 때 OS가 경고한다.

- **Windows** — "Windows의 PC 보호" 창에서 **추가 정보** → **실행**. 관리자 권한 없이 사용자 폴더에 설치된다
- **macOS** — Apple 개발자 서명이 없는 무료 배포 앱이라 처음 한 번은 직접 허용해야 한다
  1. DevNote를 응용 프로그램 폴더로 옮기고 실행한다. 막는 창이 뜨면 **완료**를 누른다
  2. **시스템 설정 → 개인정보 보호 및 보안** 맨 아래 "보안" 의 **그래도 열기**를 누른다(이 버튼은 막힌 뒤 한 시간쯤만 보인다)
  3. 다시 실행해 **열기**를 누르고 Mac 암호를 넣는다. 다음부터는 바로 열린다
  4. "손상되었기 때문에 열 수 없습니다" 가 뜨면 터미널에서 `xattr -cr /Applications/DevNote.app`을 실행한 뒤 다시 연다

  브라우저로 받은 dmg는 버전마다 이 과정을 다시 거친다. 설치한 뒤에는 **설정 → 정보**에서 새 버전을 받아 **설치**로 연다
- **Linux** — AppImage는 `chmod +x DevNote-*.AppImage` 뒤 실행한다. deb는 `sudo apt install ./DevNote-*.deb`로 설치한다

새 버전이 나오면 앱이 알아서 받아 둔다(설정 → 정보에서 끌 수 있다).

## 처음 쓸 때

1. 첫 화면에서 노트를 둘 폴더(Vault)를 정한다. 기본 위치는 홈 폴더의 `DevNote`다
2. 샘플 노트 「DevNote 둘러보기」를 읽어 본다
3. 단축키는 `Ctrl+/`(macOS는 `⌘/`), 모든 명령은 `Ctrl+Shift+P`에서 찾는다

Vault는 평범한 폴더다. 노트는 `notes` 아래에 트리와 같은 폴더 구조의 HTML 파일로, 그림은 `assets`에 저장된다. 폴더째 복사하면 백업이고, 동기화 폴더에 두면 다른 PC에서도 쓴다.

## AI와 함께 쓰기 (MCP)

**설정 → MCP**에서 Claude Code·Claude Desktop·Codex 옆의 **연결**을 누른다. 그 밖에 MCP를 지원하는 AI 도구(VS Code, Cursor, Gemini CLI 등)는 **다른 AI 도구**에서 연결 설정을 복사해 그 도구의 MCP 설정에 넣는다.

| 설정 → MCP |
|---|
| <img src="docs/images/ko/mcp-connect.png" alt="설정의 MCP 화면. Claude Code·Claude Desktop·Codex의 연결 단추와 다른 AI 도구 설정"> |

| AI에게 노트 부탁하기 |
|---|
| <img src="docs/images/ko/ai.gif" alt="Claude Code에 노트를 부탁하면 DevNote에 노트가 생기고 버전 기록에 AI로 남는다"> |

- "이 노트 아래에 RS-485 노트 만들어 줘", "DevNote에서 UART 노트 찾아서 요약해 줘", "이 문서를 DevNote 노트로 옮겨 줘" 처럼 말한다
- 트리의 노트나 본문 그림을 우클릭해 복사한 `제목 (n_…)`을 붙여 넣으면 AI가 그 노트를 찾는다
- AI가 고친 노트는 버전 기록에 **AI**로 남아 되돌릴 수 있다

직접 등록하려면 같은 화면의 **직접 하기**를 펼쳐 명령이나 설정을 복사해 넣는다.

## 의견·버그

[Issues](https://github.com/joeteo/devnote/issues)에 남긴다. 설정 → 정보에 바로 가는 단추가 있다.

## 개발

```bash
npm ci
npm run dev          # 개발 실행
npm test             # 단위 시험
npm run test:e2e     # 실제 앱을 띄우는 E2E 시험
npm run dist         # 이 OS의 설치 파일(dist/)
```

## 라이선스

[MIT](LICENSE). 함께 쓰는 오픈소스와 글꼴의 고지는 [licenses](licenses/)와 앱의 설정 → 정보 → 라이선스에 있다.
