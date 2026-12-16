/** 기호 칸의 자리(화면 좌표) */
export interface CellBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** 놓을 자리(0~칸 수). 포인터가 든 줄에서 가운데가 포인터보다 오른쪽인 첫 칸 앞이다 */
export function dropIndexAt(cells: readonly CellBox[], x: number, y: number): number {
  if (cells.length === 0) return 0;
  const distance = (cell: CellBox): number => Math.max(cell.top - y, y - cell.bottom, 0);
  const nearest = Math.min(...cells.map(distance));
  const row = cells.flatMap((cell, index) => (distance(cell) === nearest ? [index] : []));
  const before = row.find((index) => x < ((cells[index] as CellBox).left + (cells[index] as CellBox).right) / 2);
  return before ?? (row[row.length - 1] as number) + 1;
}

/** from 번째를 빼서 to 자리(빼기 전 기준) 앞에 둔다 */
export function movedSymbol(symbols: readonly string[], from: number, to: number): readonly string[] {
  const symbol = symbols[from];
  if (symbol === undefined || to === from || to === from + 1) return symbols;
  const rest = symbols.filter((_, index) => index !== from);
  const at = to > from ? to - 1 : to;
  return [...rest.slice(0, at), symbol, ...rest.slice(at)];
}
