import { formatAddress, type CellAddress } from "./cell-address.js";
import { DELETED_REFERENCE, tokenize } from "./formula-tokens.js";

type Axis = "row" | "column";

/** 주소 하나를 바꾸는 규칙. null 이면 그 자리를 #REF! 로 */
interface ReferenceRewrite {
  single(address: CellAddress): CellAddress | null;
  range(from: CellAddress, to: CellAddress): readonly [CellAddress, CellAddress] | null;
}

/** 식 안의 주소만 바꾸고 나머지 글자는 그대로 둔다. 읽을 수 없는 식은 그대로 */
function rewriteFormula(formula: string, rewrite: ReferenceRewrite): string {
  if (!formula.startsWith("=")) return formula;
  let tokens;
  try {
    tokens = tokenize(formula.slice(1), 1);
  } catch {
    return formula;
  }
  let result = "";
  let cursor = 0;
  for (const token of tokens) {
    let replacement: string | null = null;
    if (token.kind === "reference") {
      const next = rewrite.single(token.address);
      replacement = next === null ? DELETED_REFERENCE : formatAddress(next);
    } else if (token.kind === "range") {
      const next = rewrite.range(token.from, token.to);
      replacement = next === null ? DELETED_REFERENCE : `${formatAddress(next[0])}:${formatAddress(next[1])}`;
    }
    if (replacement === null) continue;
    result += formula.slice(cursor, token.start) + replacement;
    cursor = token.end;
  }
  return result + formula.slice(cursor);
}

function moved(address: CellAddress, axis: Axis, delta: number): CellAddress {
  return axis === "row" ? { ...address, row: address.row + delta } : { ...address, column: address.column + delta };
}

function indexOn(address: CellAddress, axis: Axis): number {
  return axis === "row" ? address.row : address.column;
}

/** 아래로 채우기·정렬: $ 가 없는 쪽만 rows·columns 만큼 민다. 표 앞으로 밀려나면 #REF! */
export function shiftFormula(formula: string, rows: number, columns: number): string {
  const shift = (address: CellAddress): CellAddress | null => {
    const next = {
      ...address,
      row: address.rowAbsolute ? address.row : address.row + rows,
      column: address.columnAbsolute ? address.column : address.column + columns,
    };
    return next.row < 0 || next.column < 0 ? null : next;
  };
  return rewriteFormula(formula, {
    single: shift,
    range: (from, to) => {
      const start = shift(from);
      const end = shift(to);
      return start === null || end === null ? null : [start, end];
    },
  });
}

/** 행·열을 index 자리에 count 개 넣었다. 그 뒤를 가리키던 주소를 $ 와 상관없이 민다 */
export function formulaAfterInsert(formula: string, axis: Axis, index: number, count: number): string {
  const push = (address: CellAddress): CellAddress => (indexOn(address, axis) >= index ? moved(address, axis, count) : address);
  return rewriteFormula(formula, { single: push, range: (from, to) => [push(from), push(to)] });
}

/** 행·열 [index, index+count) 를 지웠다. 지운 칸을 가리키면 #REF!, 범위는 남은 만큼 줄인다 */
export function formulaAfterDelete(formula: string, axis: Axis, index: number, count: number): string {
  const end = index + count;
  const pull = (address: CellAddress): CellAddress => (indexOn(address, axis) >= end ? moved(address, axis, -count) : address);
  return rewriteFormula(formula, {
    single: (address) => {
      const at = indexOn(address, axis);
      return at >= index && at < end ? null : pull(address);
    },
    range: (from, to) => {
      const low = Math.min(indexOn(from, axis), indexOn(to, axis));
      const high = Math.max(indexOn(from, axis), indexOn(to, axis));
      if (low >= index && high < end) return null;
      const clamp = (address: CellAddress, isLow: boolean): CellAddress => {
        const at = indexOn(address, axis);
        if (at < index) return address;
        if (at >= end) return moved(address, axis, -count);
        // 지운 줄 안의 끝은 남은 쪽 경계로 당긴다
        return isLow ? moved(address, axis, index - at) : moved(address, axis, index - 1 - at);
      };
      const fromIsLow = indexOn(from, axis) <= indexOn(to, axis);
      return [clamp(from, fromIsLow), clamp(to, !fromIsLow)];
    },
  });
}
