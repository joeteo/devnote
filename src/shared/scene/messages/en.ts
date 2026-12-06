import type { PaletteColorId } from "../palette.js";

const PALETTE_COLOR_NAMES: Readonly<Record<PaletteColorId, string>> = {
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  purple: "Purple",
  black: "Black",
  white: "White",
  neonYellow: "Neon yellow",
  neonGreen: "Neon green",
  neonPink: "Neon pink",
  skyBlue: "Sky blue",
  teal: "Teal",
  crimson: "Crimson",
  indigo: "Indigo",
  gray: "Gray",
  lightRed: "Light red",
  lightOrange: "Light orange",
  lightYellow: "Light yellow",
  lightLime: "Light lime",
  lightGreen: "Light green",
  lightBlue: "Light blue",
  lightPurple: "Light purple",
  lightPink: "Light pink",
};

/** scene.json 을 거부한 까닭은 "…: <까닭>" 꼴로 이어 붙으므로 소문자로 시작하고 마침표를 찍지 않는다 */
export const en = {
  notJson: "not valid JSON",
  unknownVersion: "unknown version",
  missingBaseSize: "original image size is missing",
  invalidCrop: "crop area is invalid",
  missingElements: "element list is missing",
  tooManyElements: (max: number) => `too many elements (max ${max})`,
  invalidElement: (position: number) => `element ${position} is invalid`,
  missingShapes: "shape list is missing",
  invalidShape: (position: number) => `shape ${position} is invalid`,
  paletteColorName: (color: PaletteColorId) => PALETTE_COLOR_NAMES[color],
};
