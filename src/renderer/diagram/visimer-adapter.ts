import { diagramEditorText, type DiagramEditorLabel } from "./messages/index.js";
import { shapeIconSvg, type ShapeIconId } from "./shape-icons.js";

/**
 * Visimer 화면을 앱에 맞춘다. Visimer 의 영어 메뉴 문구를 앱의 문구(화면 언어)로 바꾸고, 모양 메뉴의 아이콘(글자 기호)을
 * 실제 도형과 같은 그림으로 바꾼다. 색 메뉴처럼 앱이 따로 맡는 항목은 CSS(diagram-editor.css)에서 숨긴다.
 * 바꾼 요소에는 Visimer 원래 제목을 data-visimer-title 로 남긴다. CSS·다른 동작은 화면 언어와 관계없이 그것을 본다.
 */

/** Visimer 문구 → 앱 문구 항목 */
const VISIMER_LABELS: Readonly<Record<string, DiagramEditorLabel>> = {
  Delete: "deleteSelection",
  "Edit text": "editText",
  Rectangle: "shapeRectangle",
  Rounded: "shapeRounded",
  Stadium: "shapeStadium",
  Diamond: "shapeDiamond",
  Hexagon: "shapeHexagon",
  Circle: "shapeCircle",
  Cylinder: "shapeCylinder",
  Subroutine: "shapeSubroutine",
  "Node shape": "nodeShape",
  Duplicate: "duplicate",
  "Rename subgraph": "renameGroup",
  "No arrow": "arrowNone",
  Arrow: "arrowEnd",
  "Double point": "arrowBothEnds",
  Cross: "crossEnd",
  "Double cross": "crossBothEnds",
  Dot: "dotEnd",
  "Double dot": "dotBothEnds",
  Solid: "lineSolid",
  Dotted: "lineDotted",
  Thick: "lineThick",
  Invisible: "lineInvisible",
  Stroke: "lineStyle",
  "Reverse direction": "reverseDirection",
  "Edit label": "editLabel",
  "Participant type": "participantType",
  participant: "participantBox",
  actor: "participantPerson",
  Rename: "rename",
  "Message type": "messageType",
  "Click to insert here · drag to another participant to connect": "lifelineHint",
};

/** 시퀀스 생명선 + 메뉴. 글자 앞의 기호는 그대로 두고 글자만 바꾼다 */
const PLUS_MENU: Readonly<Record<string, { readonly glyph: string; readonly label: DiagramEditorLabel }>> = {
  "↩ Self message": { glyph: "↩", label: "selfMessage" },
  "▭ Note over": { glyph: "▭", label: "noteOver" },
  "▭ Note left": { glyph: "▭", label: "noteLeft" },
  "▭ Note right": { glyph: "▭", label: "noteRight" },
};

/** 모양 메뉴 칸(Visimer 제목) → 도형 아이콘 */
const SHAPE_BY_VISIMER_TITLE: Readonly<Record<string, ShapeIconId>> = {
  Rectangle: "rect",
  Rounded: "round",
  Stadium: "stadium",
  Diamond: "diamond",
  Hexagon: "hexagon",
  Circle: "circle",
  Cylinder: "cylinder",
  Subroutine: "subroutine",
  participant: "rect",
  actor: "actor",
};

/** 요소의 Visimer 원래 제목. 앱 문구로 바꾸기 전이면 지금 제목이다 */
export function visimerTitleOf(element: Element): string | null {
  return element.getAttribute("data-visimer-title") ?? element.getAttribute("title");
}

function localize(root: ParentNode): void {
  const text = diagramEditorText();
  const translate = (visimer: string | null): string | null => {
    const label = visimer === null ? undefined : VISIMER_LABELS[visimer];
    return label === undefined ? null : text[label];
  };
  // 이미 바꾼 요소는 건너뛴다. 같은 글자를 다시 넣으면 MutationObserver 가 또 불려 끝없이 돈다
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("[title]:not([data-visimer-title])"))) {
    const original = element.getAttribute("title");
    const translated = translate(original);
    if (original === null || translated === null) continue;
    element.dataset["visimerTitle"] = original;
    element.title = translated;
    element.setAttribute("aria-label", translated);
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>(".mw-popover-title, .mw-popover-panel-title, .mw-cell-label, .mw-popover-section-title"))) {
    const translated = translate(element.textContent);
    if (translated !== null && translated !== element.textContent) element.textContent = translated;
  }
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>(".mw-plus-menu > button"))) {
    const item = PLUS_MENU[button.textContent ?? ""];
    if (item === undefined) continue;
    const translated = `${item.glyph} ${text[item.label]}`;
    if (translated !== button.textContent) button.textContent = translated;
  }
  for (const glyph of Array.from(root.querySelectorAll<HTMLElement>(".mw-popover-cell > .mw-cell-glyph:not([data-shape])"))) {
    const cell = glyph.parentElement;
    const shape = cell === null ? undefined : SHAPE_BY_VISIMER_TITLE[visimerTitleOf(cell) ?? ""];
    if (shape === undefined) continue;
    glyph.dataset["shape"] = shape;
    glyph.innerHTML = shapeIconSvg(shape, 20);
  }
}

/** 캔버스 안에 메뉴가 생길 때마다 앱 문구로 바꾼다. 멈추는 함수를 돌려준다 */
export function localizeVisimer(container: HTMLElement): () => void {
  localize(container);
  const observer = new MutationObserver(() => localize(container));
  observer.observe(container, { subtree: true, childList: true });
  return () => observer.disconnect();
}
