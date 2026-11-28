import d2codingBold from "d2coding/fonts/d2coding-bold-full.woff2?url";
import d2codingRegular from "d2coding/fonts/d2coding-full.woff2?url";

/**
 * D2Coding 은 패키지 CSS 가 ttf·woff 까지 끌어와 번들이 커진다. woff2 만 직접 등록한다.
 * Pretendard 와 Noto Serif KR 은 패키지 CSS 를 그대로 쓴다.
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
}
