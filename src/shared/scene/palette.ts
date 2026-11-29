/**
 * 표시 색 팔레트. 3행 × 8색. 모든 색 옵션(선·채우기·글자·글자 배경·번호)이 이 하나를 쓴다(설계서 5.3).
 * 윗줄에 숫자키 1~8 을 배정한다.
 */

export interface PaletteColor {
  readonly name: string;
  readonly hex: string;
}

export const PALETTE_ROWS: readonly (readonly PaletteColor[])[] = [
  [
    { name: "빨강", hex: "#f03e3e" },
    { name: "주황", hex: "#f76707" },
    { name: "노랑", hex: "#fcc419" },
    { name: "초록", hex: "#37b24d" },
    { name: "파랑", hex: "#1c7ed6" },
    { name: "보라", hex: "#7048e8" },
    { name: "검정", hex: "#212529" },
    { name: "흰색", hex: "#ffffff" },
  ],
  [
    { name: "형광노랑", hex: "#ffe600" },
    { name: "형광연두", hex: "#94d82d" },
    { name: "형광분홍", hex: "#f06595" },
    { name: "하늘", hex: "#22b8cf" },
    { name: "청록", hex: "#0ca678" },
    { name: "진홍", hex: "#c2255c" },
    { name: "남색", hex: "#364fc7" },
    { name: "회색", hex: "#868e96" },
  ],
  [
    { name: "연한빨강", hex: "#ffc9c9" },
    { name: "연한주황", hex: "#ffd8a8" },
    { name: "연한노랑", hex: "#ffec99" },
    { name: "연한연두", hex: "#d8f5a2" },
    { name: "연한초록", hex: "#96f2d7" },
    { name: "연한하늘", hex: "#a5d8ff" },
    { name: "연한보라", hex: "#d0bfff" },
    { name: "연한분홍", hex: "#fcc2d7" },
  ],
];

export const PALETTE: readonly PaletteColor[] = PALETTE_ROWS.flat();

export function isPaletteColor(hex: string): boolean {
  return PALETTE.some((color) => color.hex === hex);
}
