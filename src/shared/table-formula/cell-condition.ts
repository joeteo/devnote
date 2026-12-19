import { parseCellNumber } from "./number-format.js";

/** 조건부 색의 조건: 크다 · 작다 · 같다 · 범위 밖 */
export const CELL_CONDITION_KINDS = ["gt", "lt", "eq", "outside"] as const;
export type CellConditionKind = (typeof CELL_CONDITION_KINDS)[number];

/** 칸의 조건. first·second 는 친 글 그대로(0x10 도 된다). second 는 범위 밖의 최대 */
export interface CellCondition {
  readonly kind: CellConditionKind;
  readonly first: string;
  readonly second: string;
}

const SYMBOLS: Readonly<Record<Exclude<CellConditionKind, "outside">, string>> = { gt: ">", lt: "<", eq: "=" };
const OUTSIDE_PREFIX = "out:";

/** data-when 글(">100" · "<0x10" · "=5" · "out:900~1100")을 읽는다. 숫자가 아니면 null */
export function parseCellCondition(text: string): CellCondition | null {
  if (text.startsWith(OUTSIDE_PREFIX)) {
    const [first, second, ...rest] = text.slice(OUTSIDE_PREFIX.length).split("~");
    if (first === undefined || second === undefined || rest.length > 0) return null;
    return parseCellNumber(first) === null || parseCellNumber(second) === null ? null : { kind: "outside", first: first.trim(), second: second.trim() };
  }
  const kind = (Object.keys(SYMBOLS) as (keyof typeof SYMBOLS)[]).find((key) => text.startsWith(SYMBOLS[key]));
  if (kind === undefined) return null;
  const first = text.slice(1).trim();
  return parseCellNumber(first) === null ? null : { kind, first, second: "" };
}

/** 저장할 data-when 글 */
export function cellConditionText(condition: CellCondition): string {
  return condition.kind === "outside" ? `${OUTSIDE_PREFIX}${condition.first.trim()}~${condition.second.trim()}` : `${SYMBOLS[condition.kind]}${condition.first.trim()}`;
}

/** 칸 숫자가 조건에 맞는지. 숫자가 아닌 칸은 맞지 않는다 */
export function cellConditionMet(condition: CellCondition, value: number | null): boolean {
  const first = parseCellNumber(condition.first);
  if (value === null || first === null) return false;
  if (condition.kind === "gt") return value > first;
  if (condition.kind === "lt") return value < first;
  if (condition.kind === "eq") return Math.abs(value - first) < 1e-9;
  const second = parseCellNumber(condition.second);
  if (second === null) return false;
  return value < Math.min(first, second) || value > Math.max(first, second);
}
