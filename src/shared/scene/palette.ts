/**
 * 표시 색 팔레트. 3행 × 8색. 모든 색 옵션(선·채우기·글자·글자 배경·번호)이 이 하나를 쓴다(설계서 5.3).
 * 윗줄에 숫자키 1~8 을 배정한다.
 */

export type PaletteColorId =
  | "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "black" | "white"
  | "neonYellow" | "neonGreen" | "neonPink" | "skyBlue" | "teal" | "crimson" | "indigo" | "gray"
  | "lightRed" | "lightOrange" | "lightYellow" | "lightLime" | "lightGreen" | "lightBlue" | "lightPurple" | "lightPink";

/** 색 이름은 화면 언어를 따른다(sceneText().paletteColorName) */
export interface PaletteColor {
  readonly id: PaletteColorId;
  readonly hex: string;
}

export const PALETTE_ROWS: readonly (readonly PaletteColor[])[] = [
  [
    { id: "red", hex: "#f03e3e" },
    { id: "orange", hex: "#f76707" },
    { id: "yellow", hex: "#fcc419" },
    { id: "green", hex: "#37b24d" },
    { id: "blue", hex: "#1c7ed6" },
    { id: "purple", hex: "#7048e8" },
    { id: "black", hex: "#212529" },
    { id: "white", hex: "#ffffff" },
  ],
  [
    { id: "neonYellow", hex: "#ffe600" },
    { id: "neonGreen", hex: "#94d82d" },
    { id: "neonPink", hex: "#f06595" },
    { id: "skyBlue", hex: "#22b8cf" },
    { id: "teal", hex: "#0ca678" },
    { id: "crimson", hex: "#c2255c" },
    { id: "indigo", hex: "#364fc7" },
    { id: "gray", hex: "#868e96" },
  ],
  [
    { id: "lightRed", hex: "#ffc9c9" },
    { id: "lightOrange", hex: "#ffd8a8" },
    { id: "lightYellow", hex: "#ffec99" },
    { id: "lightLime", hex: "#d8f5a2" },
    { id: "lightGreen", hex: "#96f2d7" },
    { id: "lightBlue", hex: "#a5d8ff" },
    { id: "lightPurple", hex: "#d0bfff" },
    { id: "lightPink", hex: "#fcc2d7" },
  ],
];

export const PALETTE: readonly PaletteColor[] = PALETTE_ROWS.flat();

export function isPaletteColor(hex: string): boolean {
  return PALETTE.some((color) => color.hex === hex);
}
