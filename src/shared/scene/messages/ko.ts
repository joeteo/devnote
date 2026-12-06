import type { Translation } from "../../i18n/index.js";
import type { PaletteColorId } from "../palette.js";
import type { en } from "./en.js";

const PALETTE_COLOR_NAMES: Readonly<Record<PaletteColorId, string>> = {
  red: "빨강",
  orange: "주황",
  yellow: "노랑",
  green: "초록",
  blue: "파랑",
  purple: "보라",
  black: "검정",
  white: "흰색",
  neonYellow: "형광노랑",
  neonGreen: "형광연두",
  neonPink: "형광분홍",
  skyBlue: "하늘",
  teal: "청록",
  crimson: "진홍",
  indigo: "남색",
  gray: "회색",
  lightRed: "연한빨강",
  lightOrange: "연한주황",
  lightYellow: "연한노랑",
  lightLime: "연한연두",
  lightGreen: "연한초록",
  lightBlue: "연한하늘",
  lightPurple: "연한보라",
  lightPink: "연한분홍",
};

export const ko: Translation<typeof en> = {
  notJson: "JSON 이 아니다",
  unknownVersion: "알 수 없는 버전",
  missingBaseSize: "원본 크기가 없다",
  invalidCrop: "자르기 범위가 틀렸다",
  missingElements: "요소 목록이 없다",
  tooManyElements: (max) => `요소가 너무 많다(${max}개까지)`,
  invalidElement: (position) => `${position}번째 요소가 틀렸다`,
  missingShapes: "도형 목록이 없다",
  invalidShape: (position) => `${position}번째 도형이 틀렸다`,
  paletteColorName: (color) => PALETTE_COLOR_NAMES[color],
};
