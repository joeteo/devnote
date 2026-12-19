import { plainAddress, type CellAddress } from "./cell-address.js";
import { evaluateFormula } from "./formula-evaluate.js";
import { FormulaError, type FormulaProblem } from "./formula-problem.js";
import { formatCellNumber, hexDigitsOf, parseCellNumber, type NumberFormat } from "./number-format.js";

/** 표 칸 하나. 편집기 노드와 저장 HTML 이 같은 모양으로 넘긴다 */
export interface SheetCellInput {
  /** 지금 칸 글 */
  readonly text: string;
  /** "=" 로 시작하는 수식(data-formula) */
  readonly formula: string | null;
  /** 서식을 입힌 친 숫자의 원래 글(data-value) */
  readonly value: string | null;
  readonly format: NumberFormat;
  readonly rowspan: number;
  readonly colspan: number;
}

export interface SheetCellResult {
  /** 수식·서식 칸이 보일 글. 그 밖의 칸은 null(칸 글 그대로) */
  readonly display: string | null;
  /** 칸의 숫자 값. 빈 칸·숫자가 아닌 칸·오류는 null */
  readonly number: number | null;
  readonly problem: FormulaProblem | null;
}

interface Placed {
  readonly cell: SheetCellInput;
  readonly row: number;
  readonly column: number;
}

/**
 * 표 하나의 계산. 칸은 행마다 문서 순서로 받고, 합친 칸이 차지한 자리를 건너뛰며 열을 매긴다.
 * errorLabel: 오류 칸에 보일 글(화면 언어)
 */
export class TableSheet {
  /** [행][열] → 그 자리를 차지한 칸 */
  private readonly grid: (Placed | undefined)[][] = [];
  private readonly placed: Placed[][] = [];
  private readonly results = new Map<Placed, SheetCellResult>();
  private readonly evaluating = new Set<Placed>();

  constructor(
    rows: readonly (readonly SheetCellInput[])[],
    private readonly errorLabel: string,
  ) {
    rows.forEach((cells, row) => {
      const line: Placed[] = [];
      let column = 0;
      for (const cell of cells) {
        while (this.grid[row]?.[column] !== undefined) column += 1;
        const placed = { cell, row, column };
        line.push(placed);
        for (let r = row; r < row + Math.max(1, cell.rowspan); r += 1) {
          for (let c = column; c < column + Math.max(1, cell.colspan); c += 1) (this.grid[r] ??= [])[c] = placed;
        }
        column += Math.max(1, cell.colspan);
      }
      this.placed.push(line);
    });
  }

  get rowCount(): number {
    return this.placed.length;
  }

  get columnCount(): number {
    return Math.max(0, ...this.grid.map((line) => line.length));
  }

  /** 행 안 index 번째 칸의 자리(왼쪽 위) */
  positionOf(row: number, index: number): { readonly row: number; readonly column: number } {
    const placed = this.placed[row]![index]!;
    return { row: placed.row, column: placed.column };
  }

  /** 행 안 index 번째 칸의 결과 */
  result(row: number, index: number): SheetCellResult {
    return this.resultOf(this.placed[row]![index]!);
  }

  private resultOf(placed: Placed): SheetCellResult {
    const known = this.results.get(placed);
    if (known !== undefined) return known;
    const result = this.compute(placed);
    this.results.set(placed, result);
    return result;
  }

  private compute(placed: Placed): SheetCellResult {
    const { cell } = placed;
    if (cell.formula === null && cell.value === null) return { display: null, number: parseCellNumber(cell.text), problem: null };
    try {
      const number = cell.formula !== null ? this.evaluate(placed, cell.formula) : parseCellNumber(cell.value!);
      if (number === null) return { display: cell.value, number: null, problem: null };
      return { display: formatCellNumber(number, cell.format, cell.formula === null ? hexDigitsOf(cell.value!) : 0), number, problem: null };
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      return { display: this.errorLabel, number: null, problem: error.problem };
    }
  }

  private evaluate(placed: Placed, formula: string): number {
    if (this.evaluating.has(placed)) throw new FormulaError({ kind: "cycle" });
    this.evaluating.add(placed);
    try {
      const value = evaluateFormula(formula, {
        number: (row, column) => this.referencedNumber(row, column),
        range: (from, to) => this.rangeNumbers(from, to),
      });
      if (!Number.isFinite(value)) throw new FormulaError({ kind: "divideByZero" });
      return value;
    } finally {
      this.evaluating.delete(placed);
    }
  }

  private referencedNumber(row: number, column: number): number {
    const placed = this.grid[row]?.[column];
    const address = plainAddress(row, column);
    if (placed === undefined) throw new FormulaError({ kind: "outside", address });
    return this.numberOf(placed, address);
  }

  private numberOf(placed: Placed, address: string): number {
    if (this.evaluating.has(placed)) throw new FormulaError({ kind: "cycle" });
    const result = this.resultOf(placed);
    if (result.problem !== null) throw new FormulaError(result.problem.kind === "cycle" ? result.problem : { kind: "errorIn", address });
    if (result.number !== null) return result.number;
    if (placed.cell.formula === null && placed.cell.text.trim() === "") return 0;
    throw new FormulaError({ kind: "notNumber", address });
  }

  private rangeNumbers(from: CellAddress, to: CellAddress): number[] {
    const top = Math.min(from.row, to.row);
    const bottom = Math.max(from.row, to.row);
    const left = Math.min(from.column, to.column);
    const right = Math.max(from.column, to.column);
    if (bottom >= this.rowCount || right >= this.columnCount) {
      throw new FormulaError({ kind: "outside", address: plainAddress(Math.min(bottom, Math.max(top, this.rowCount)), right) });
    }
    const seen = new Set<Placed>();
    const numbers: number[] = [];
    for (let row = top; row <= bottom; row += 1) {
      for (let column = left; column <= right; column += 1) {
        const placed = this.grid[row]?.[column];
        if (placed === undefined || seen.has(placed)) continue;
        seen.add(placed);
        // 범위 합은 빈 칸·글자 칸을 건너뛴다(Excel 과 같다)
        const result = this.resultOf(placed);
        if (this.evaluating.has(placed)) throw new FormulaError({ kind: "cycle" });
        if (result.problem !== null) throw new FormulaError({ kind: "errorIn", address: plainAddress(placed.row, placed.column) });
        if (result.number !== null) numbers.push(result.number);
      }
    }
    return numbers;
  }
}
