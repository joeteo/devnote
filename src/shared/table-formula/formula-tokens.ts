import { parseAddress, type CellAddress } from "./cell-address.js";
import { FormulaError } from "./formula-problem.js";

export type FormulaToken =
  | { readonly kind: "number"; readonly value: number; readonly start: number; readonly end: number }
  | { readonly kind: "reference"; readonly address: CellAddress; readonly start: number; readonly end: number }
  | { readonly kind: "range"; readonly from: CellAddress; readonly to: CellAddress; readonly start: number; readonly end: number }
  | { readonly kind: "function"; readonly name: string; readonly start: number; readonly end: number }
  | { readonly kind: "deleted"; readonly start: number; readonly end: number }
  | { readonly kind: "operator"; readonly operator: Operator; readonly start: number; readonly end: number }
  | { readonly kind: "open" | "close" | "comma"; readonly start: number; readonly end: number };

export type Operator = "+" | "-" | "*" | "/" | "&" | "|" | "^" | "~" | "<<" | ">>";

/** 지운 칸을 가리키던 주소 자리 */
export const DELETED_REFERENCE = "#REF!";

const ADDRESS = String.raw`\$?[A-Za-z]{1,3}\$?[1-9]\d{0,4}`;
const RULES: readonly (readonly [RegExp, (text: string, start: number, end: number) => FormulaToken | null])[] = [
  [/^\s+/, () => null],
  [/^0[xX][0-9a-fA-F]+/, (text, start, end) => ({ kind: "number", value: parseInt(text.slice(2), 16), start, end })],
  [/^0[bB][01]+/, (text, start, end) => ({ kind: "number", value: parseInt(text.slice(2), 2), start, end })],
  [/^(?:\d+(?:\.\d*)?|\.\d+)/, (text, start, end) => ({ kind: "number", value: Number(text), start, end })],
  [new RegExp(`^${ADDRESS}:${ADDRESS}(?![A-Za-z0-9_])`), (text, start, end) => {
    const [from, to] = text.split(":");
    return { kind: "range", from: parseAddress(from!)!, to: parseAddress(to!)!, start, end };
  }],
  [new RegExp(`^${ADDRESS}(?![A-Za-z0-9_(])`), (text, start, end) => ({ kind: "reference", address: parseAddress(text)!, start, end })],
  [/^[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/, (text, start, end) => ({ kind: "function", name: text.toUpperCase(), start, end })],
  [/^#REF!/, (_text, start, end) => ({ kind: "deleted", start, end })],
  [/^(?:<<|>>|[-+*/&|^~])/, (text, start, end) => ({ kind: "operator", operator: text as Operator, start, end })],
  [/^\(/, (_text, start, end) => ({ kind: "open", start, end })],
  [/^\)/, (_text, start, end) => ({ kind: "close", start, end })],
  [/^,/, (_text, start, end) => ({ kind: "comma", start, end })],
];

/** 앞의 = 를 뺀 식을 낱말로 자른다. 읽을 수 없는 글자가 있으면 FormulaError(syntax) */
export function tokenize(expression: string, offset = 0): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let index = 0;
  while (index < expression.length) {
    const rest = expression.slice(index);
    const rule = RULES.find(([pattern]) => pattern.test(rest));
    if (rule === undefined) throw new FormulaError({ kind: "syntax" });
    const text = rule[0].exec(rest)![0];
    const token = rule[1](text, offset + index, offset + index + text.length);
    if (token !== null) tokens.push(token);
    index += text.length;
  }
  return tokens;
}
