import d2codingBold from "d2coding/fonts/d2coding-bold-full.woff2?url";
import d2codingRegular from "d2coding/fonts/d2coding-full.woff2?url";
import pretendardVariable from "pretendard/dist/web/variable/woff2/PretendardVariable.woff2?url";

/**
 * D2Coding 은 패키지 CSS 가 ttf·woff 까지 끌어와 번들이 커진다. woff2 만 직접 등록한다.
 * Pretendard 는 패키지 CSS 를 그대로 쓴다.
 */
const FACES: readonly [string, string][] = [
  [d2codingRegular, "400"],
  [d2codingBold, "700"],
];

export function registerBundledFonts(): void {
  for (const [url, weight] of FACES) {
    const face = new FontFace("D2Coding", `url(${url}) format("woff2")`, { weight, display: "swap" });
    document.fonts.add(face);
  }
  setDrawingFont(null);
}

/**
 * 이미지 편집 엔진(Excalidraw)은 글자를 "Helvetica" 라는 이름으로 그리고, 그 이름을 시스템 글꼴로 보고 등록하지 않는다.
 * 그 이름에 노트 본문 글꼴을 걸어 그림 속 글자를 본문과 같게 한다. 문서에 등록한 글꼴이 같은 이름의 시스템 글꼴보다 먼저 잡힌다.
 * 본문 글꼴이 이 PC 에 없으면 Pretendard 로 그린다
 */
const DRAWING_FAMILY = "Helvetica";
let drawingFace: FontFace | null = null;

export function setDrawingFont(bodyFont: string | null): void {
  if (drawingFace !== null) document.fonts.delete(drawingFace);
  // local() 은 글꼴 전체 이름으로 찾는다. 보통 글꼴 이름 그대로이고, 몇몇은 뒤에 Regular 가 붙는다
  const installed = bodyFont === null ? "" : `local(${JSON.stringify(bodyFont)}), local(${JSON.stringify(`${bodyFont} Regular`)}), `;
  drawingFace = new FontFace(DRAWING_FAMILY, `${installed}url(${pretendardVariable}) format("woff2")`);
  document.fonts.add(drawingFace);
}

/** 그림 속 글자를 재거나 그리기 전에 기다린다. 읽지 못하면 엔진이 대신 고른 글꼴로 그린다 */
export async function drawingFontReady(): Promise<void> {
  await drawingFace?.load().catch(() => undefined);
}
