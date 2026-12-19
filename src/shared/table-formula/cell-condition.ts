import { parseCellNumber } from "./number-format.js";

/** 조건부 색의 조건(고르는 차례): 숫자 비교, 같음·다름, 글 포함, 범위 안·밖 */
export const CELL_CONDITION_KINDS = ["gt", "ge", "lt", "le", "eq", "ne", "contains", "inside", "outside"] as const;
export type CellConditionKind = (typeof CELL_CONDITION_KINDS)[number];
type RangeKind = "inside" | "outside";
type PrefixKind = Exclude<CellConditionKind, RangeKind>;

/** 칸의 조건. first·second 는 친 글 그대로(0x10 도 된다). =·≠·포함의 first 는 글이어도 된다. second 는 범위의 최대 */
export interface CellCondition {
  readonly kind: CellConditionKind;
  readonly first: string;
  readonly second: string;
}

/** 저장 글의 앞머리. 두 글자짜리(>=·<=·!=)를 먼저 맞춘다 */
const PREFIXES: Readonly<Record<PrefixKind, string>> = { ge: ">=", le: "<=", ne: "!=", contains: "has:", gt: ">", lt: "<", eq: "=" };
const RANGE_PREFIXES: Readonly<Record<RangeKind, string>> = { inside: "in:", outside: "out:" };
/** 값이 글이어도 되는 조건 */
const TEXT_KINDS: readonly CellConditionKind[] = ["eq", "ne", "contains"];

export function isRangeCondition(kind: CellConditionKind): kind is RangeKind {
  return kind === "inside" || kind === "outside";
}

/** data-when 글(">100" · ">=0x10" · "=FAIL" · "!=PASS" · "has:ERR" · "in:900~1100" · "out:900~1100")을 읽는다. 맞지 않으면 null */
export function parseCellCondition(text: string): CellCondition | null {
  for (const kind of ["inside", "outside"] as const) {
    if (!text.startsWith(RANGE_PREFIXES[kind])) continue;
    const [first, second, ...rest] = text.slice(RANGE_PREFIXES[kind].length).split("~");
    if (first === undefined || second === undefined || rest.length > 0) return null;
    return parseCellNumber(first) === null || parseCellNumber(second) === null ? null : { kind, first: first.trim(), second: second.trim() };
  }
  const kind = (Object.keys(PREFIXES) as PrefixKind[]).find((key) => text.startsWith(PREFIXES[key]));
  if (kind === undefined) return null;
  const first = text.slice(PREFIXES[kind].length).trim();
  if (first === "") return null;
  return TEXT_KINDS.includes(kind) || parseCellNumber(first) !== null ? { kind, first, second: "" } : null;
}

/** 저장할 data-when 글 */
export function cellConditionText(condition: CellCondition): string {
  const { kind } = condition;
  return isRangeCondition(kind) ? `${RANGE_PREFIXES[kind]}${condition.first.trim()}~${condition.second.trim()}` : `${PREFIXES[kind]}${condition.first.trim()}`;
}

/**
 * 칸이 조건에 맞는지. value 는 칸 숫자(숫자가 아니면 null), text 는 보이는 글.
 * =·≠ 는 둘 다 숫자면 숫자로, 아니면 글로 따지고, 글은 앞뒤 공백·대소문자를 무시한다(Excel 과 같다).
 * ≠·포함은 빈 칸을 칠하지 않는다. 크기 비교·범위는 숫자 칸만 맞는다. 범위 안은 경계를 포함하고 범위 밖은 그 반대다
 */
export function cellConditionMet(condition: CellCondition, value: number | null, text: string): boolean {
  const first = parseCellNumber(condition.first);
  const shown = text.trim().toLowerCase();
  const wanted = condition.first.trim().toLowerCase();
  if (condition.kind === "contains") return shown !== "" && shown.includes(wanted);
  if (condition.kind === "eq" || condition.kind === "ne") {
    if (shown === "") return false;
    const same = first !== null && value !== null ? Math.abs(value - first) < 1e-9 : shown === wanted;
    return condition.kind === "eq" ? same : !same;
  }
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
    default: {
      const second = parseCellNumber(condition.second);
      if (second === null) return false;
      const inside = value >= Math.min(first, second) && value <= Math.max(first, second);
      return condition.kind === "inside" ? inside : !inside;
    }
  }
}
