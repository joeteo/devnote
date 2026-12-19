import { FormulaError } from "./formula-problem.js";

/** 칸 숫자를 보이는 모양. 보이는 값만 바꾸고 다른 칸이 가리킬 때는 원래 값을 쓴다 */
export interface NumberFormat {
  /** 천 단위 쉼표 */
  readonly comma: boolean;
  /** 소수 자리. null 이면 여섯째 자리에서 반올림하고 끝의 0 을 지운다 */
  readonly decimals: number | null;
  /** 0x1F 처럼 16진수로. 켜면 쉼표·소수 자리는 쓰지 않는다 */
  readonly hex: boolean;
  /** 16진수 자리 수(앞을 0 으로 채운다). null 이면 친 자리 수, 수식 결과는 필요한 자리만 */
  readonly digits: number | null;
}

export const PLAIN_NUMBER_FORMAT: NumberFormat = { comma: false, decimals: null, hex: false, digits: null };
export const MAX_DECIMALS = 10;
export const MAX_HEX_DIGITS = 16;
const GENERAL_DECIMALS = 6;

export function hasNumberFormat(format: NumberFormat): boolean {
  return format.comma || format.decimals !== null || format.hex;
}

const DECIMAL_PATTERN = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$|^[+-]?\.\d+$/;
const HEX_PATTERN = /^([+-]?)0x([0-9a-f]+)$/i;
const BINARY_PATTERN = /^([+-]?)0b([01]+)$/i;

/** 칸 글을 숫자로 읽는다. 쉼표가 든 숫자·0x1F·0b1010 도 읽는다. 빈 글·숫자가 아닌 글은 null */
export function parseCellNumber(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const hex = HEX_PATTERN.exec(trimmed);
  if (hex !== null) return (hex[1] === "-" ? -1 : 1) * parseInt(hex[2]!, 16);
  const binary = BINARY_PATTERN.exec(trimmed);
  if (binary !== null) return (binary[1] === "-" ? -1 : 1) * parseInt(binary[2]!, 2);
  return DECIMAL_PATTERN.test(trimmed) ? Number(trimmed.replace(/,/g, "")) : null;
}

/** 16진수로 친 글(0x00)의 자리 수. 16진수가 아니면 0 */
export function hexDigitsOf(text: string): number {
  return HEX_PATTERN.exec(text.trim())?.[2]?.length ?? 0;
}

/** 보이는 글. 16진수는 format.digits(없으면 hexDigits) 자리까지 앞을 0 으로 채운다. 16진수로 보일 수 없는 값이면 FormulaError(hexNotInteger) */
export function formatCellNumber(value: number, format: NumberFormat, hexDigits = 0): string {
  if (format.hex) {
    if (!Number.isSafeInteger(value)) throw new FormulaError({ kind: "hexNotInteger" });
    return `${value < 0 ? "-" : ""}0x${Math.abs(value).toString(16).toUpperCase().padStart(format.digits ?? hexDigits, "0")}`;
  }
  const text = format.decimals === null ? generalText(value) : value.toFixed(format.decimals);
  return format.comma ? withCommas(text) : text;
}

/** 16진수로 보일 때의 자리 수. 16진수 자리 늘리기·줄이기가 여기서 시작한다 */
export function shownHexDigits(value: number, typed: string | null): number {
  return Math.max(typed === null ? 0 : hexDigitsOf(typed), Math.abs(Math.trunc(value)).toString(16).length);
}

/** 서식 없이 보일 때의 소수 자리 수. 소수 자리 늘리기·줄이기가 여기서 시작한다 */
export function shownDecimals(value: number): number {
  const fraction = generalText(value).split(".")[1];
  return fraction === undefined ? 0 : fraction.length;
}

function generalText(value: number): string {
  const rounded = Number(value.toFixed(GENERAL_DECIMALS));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function withCommas(text: string): string {
  const [integer, fraction] = text.split(".");
  const grouped = integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}
