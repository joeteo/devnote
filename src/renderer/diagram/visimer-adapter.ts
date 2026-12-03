import { shapeIconSvg, type ShapeIconId } from "./shape-icons.js";

/**
 * Visimer 화면을 앱에 맞춘다. Visimer 는 메뉴 문구가 영어라 한국어로 바꾸고, 모양 메뉴의 아이콘(글자 기호)을
 * 실제 도형과 같은 그림으로 바꾼다. 색 메뉴처럼 앱이 따로 맡는 항목은 CSS(diagram-editor.css)에서 숨긴다.
 */

const KOREAN: Readonly<Record<string, string>> = {
  Delete: "삭제",
  "Edit text": "글자 고치기",
  Rectangle: "사각형",
  Rounded: "둥근 사각형",
  Stadium: "시작·끝",
  Diamond: "판단",
  Hexagon: "육각형",
  Circle: "원",
  Cylinder: "저장소",
  Subroutine: "하위 처리",
  "Node shape": "모양",
  Duplicate: "복제",
  "Rename subgraph": "묶음 이름 고치기",
  "No arrow": "화살표 없음",
  Arrow: "화살표",
  "Double point": "양쪽 화살표",
  Cross: "X 끝",
  "Double cross": "양쪽 X 끝",
  Dot: "점 끝",
  "Double dot": "양쪽 점 끝",
  Solid: "실선",
  Dotted: "점선",
  Thick: "굵은 선",
  Invisible: "보이지 않는 선",
  Stroke: "선 모양",
  "Reverse direction": "방향 뒤집기",
  "State type": "상태 종류",
  "Add note": "메모 달기",
  Note: "메모",
  "Move to composite": "복합 상태로 묶기",
  "Edit label": "글자 고치기",
  "Edit line": "줄 고치기",
  "Edit value": "값 고치기",
  "Participant type": "참여자 종류",
  participant: "상자",
  actor: "사람",
  Rename: "이름 고치기",
  "Message type": "메시지 종류",
  "Wrap in fragment": "조각으로 감싸기",
  Fragment: "조각",
  "Click to insert here · drag to another participant to connect": "끌어서 다른 참여자로 메시지 · 누르면 자기 메시지·메모",
};

/** 시퀀스 생명선 + 메뉴. 글자 앞의 기호까지 한 덩어리다 */
const PLUS_MENU: Readonly<Record<string, string>> = {
  "↩ Self message": "↩ 자기 메시지",
  "▭ Note over": "▭ 메모 (위)",
  "▭ Note left": "▭ 메모 (왼쪽)",
  "▭ Note right": "▭ 메모 (오른쪽)",
};

/** 모양 메뉴 칸(한국어 이름) → 도형 아이콘 */
const SHAPE_BY_TITLE: Readonly<Record<string, ShapeIconId>> = {
  사각형: "rect",
  "둥근 사각형": "round",
  "시작·끝": "stadium",
  판단: "diamond",
  육각형: "hexagon",
  원: "circle",
  저장소: "cylinder",
  "하위 처리": "subroutine",
  상자: "rect",
  사람: "actor",
};

function translate(text: string | null): string | null {
  if (text === null) return null;
  return KOREAN[text] ?? null;
}

function localize(root: ParentNode): void {
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("[title]"))) {
    const korean = translate(element.getAttribute("title"));
    if (korean !== null) {
      element.title = korean;
      element.setAttribute("aria-label", korean);
    }
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>(".mw-popover-title, .mw-popover-panel-title, .mw-cell-label, .mw-popover-section-title"))) {
    const korean = translate(element.textContent);
    if (korean !== null) element.textContent = korean;
  }
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>(".mw-plus-menu > button"))) {
    const korean = PLUS_MENU[button.textContent ?? ""];
    if (korean !== undefined) button.textContent = korean;
  }
  for (const glyph of Array.from(root.querySelectorAll<HTMLElement>(".mw-popover-cell > .mw-cell-glyph:not([data-shape])"))) {
    const shape = SHAPE_BY_TITLE[glyph.parentElement?.getAttribute("title") ?? ""];
    if (shape === undefined) continue;
    glyph.dataset["shape"] = shape;
    glyph.innerHTML = shapeIconSvg(shape, 20);
  }
}

/** 캔버스 안에 메뉴가 생길 때마다 한국어로 바꾼다. 멈추는 함수를 돌려준다 */
export function localizeVisimer(container: HTMLElement): () => void {
  localize(container);
  const observer = new MutationObserver(() => localize(container));
  observer.observe(container, { subtree: true, childList: true });
  return () => observer.disconnect();
}
