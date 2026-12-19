import { parseCellNumber } from "./number-format.js";

/** 조건부 색의 조건: 비교(크다·이상·작다·이하·같다)와 범위(안·밖) */
export const CELL_COMPARE_KINDS = ["gt", "ge", "lt", "le", "eq"] as const;
export const CELL_RANGE_KINDS = ["inside", "outside"] as const;
export const CELL_CONDITION_KINDS = [...CELL_COMPARE_KINDS, ...CELL_RANGE_KINDS] as const;
export type CellConditionKind = (typeof CELL_CONDITION_KINDS)[number];
type CompareKind = (typeof CELL_COMPARE_KINDS)[number];
type RangeKind = (typeof CELL_RANGE_KINDS)[number];

/** 칸의 조건. first·second 는 친 글 그대로(0x10 도 된다). = 의 first 는 글이어도 된다. second 는 범위의 최대 */
export interface CellCondition {
  readonly kind: CellConditionKind;
  readonly first: string;
  readonly second: string;
}

/** 저장 글의 앞머리. 두 글자짜리(>=·<=)를 먼저 맞춘다 */
const SYMBOLS: Readonly<Record<CompareKind, string>> = { ge: ">=", le: "<=", gt: ">", lt: "<", eq: "=" };
const RANGE_PREFIXES: Readonly<Record<RangeKind, string>> = { inside: "in:", outside: "out:" };

export function isRangeCondition(kind: CellConditionKind): kind is RangeKind {
  return kind === "inside" || kind === "outside";
}

/** data-when 글(">100" · ">=0x10" · "=5" · "=FAIL" · "in:900~1100" · "out:900~1100")을 읽는다. = 말고 숫자가 아니면 null */
export function parseCellCondition(text: string): CellCondition | null {
  for (const kind of CELL_RANGE_KINDS) {
    if (!text.startsWith(RANGE_PREFIXES[kind])) continue;
    const [first, second, ...rest] = text.slice(RANGE_PREFIXES[kind].length).split("~");
    if (first === undefined || second === undefined || rest.length > 0) return null;
    return parseCellNumber(first) === null || parseCellNumber(second) === null ? null : { kind, first: first.trim(), second: second.trim() };
  }
  const kind = (Object.keys(SYMBOLS) as CompareKind[]).find((key) => text.startsWith(SYMBOLS[key]));
  if (kind === undefined) return null;
  const first = text.slice(SYMBOLS[kind].length).trim();
  if (kind === "eq") return first === "" ? null : { kind, first, second: "" };
  return parseCellNumber(first) === null ? null : { kind, first, second: "" };
}

/** 저장할 data-when 글 */
export function cellConditionText(condition: CellCondition): string {
  const { kind } = condition;
  return isRangeCondition(kind) ? `${RANGE_PREFIXES[kind]}${condition.first.trim()}~${condition.second.trim()}` : `${SYMBOLS[kind]}${condition.first.trim()}`;
}

/**
 * 칸이 조건에 맞는지. value 는 칸 숫자(숫자가 아니면 null), text 는 보이는 글.
 * = 는 값이 숫자면 숫자로, 글이면 보이는 글과(앞뒤 공백 무시, 대소문자 무시 — Excel 과 같다) 따진다.
 * 나머지는 숫자 칸만 맞을 수 있다. 범위 안은 경계를 포함하고 범위 밖은 그 반대다
 */
export function cellConditionMet(condition: CellCondition, value: number | null, text: string): boolean {
  const first = parseCellNumber(condition.first);
  if (condition.kind === "eq" && first === null) return text.trim().toLowerCase() === condition.first.trim().toLowerCase();
  if (value === null || first === null) return false;
  const equal = Math.abs(value - first) < 1e-9;
  switch (condition.kind) {
    case "gt":
      return value > first && !equal;
    case "ge":
      return value > first || equal;
    case "lt":
      return value < first && !equal;
    case "le":
      return value < first || equal;
    case "eq":
      return equal;
    default: {
      const second = parseCellNumber(condition.second);
      if (second === null) return false;
      const inside = value >= Math.min(first, second) && value <= Math.max(first, second);
      return condition.kind === "inside" ? inside : !inside;
    }
  }
}
