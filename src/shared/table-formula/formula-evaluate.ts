import type { CellAddress } from "./cell-address.js";
import { FormulaError } from "./formula-problem.js";
import { tokenize, type FormulaToken, type Operator } from "./formula-tokens.js";

/** 식이 칸 값을 읽는 길. 숫자로 읽을 수 없으면 FormulaError 를 던진다 */
export interface FormulaCells {
  /** 주소의 칸 값. 합친 칸 안의 주소는 왼쪽 위 칸이다 */
  number(row: number, column: number): number;
  /** 범위 안의 서로 다른 칸 값(합친 칸은 한 번) */
  range(from: CellAddress, to: CellAddress): readonly number[];
}

/** "=" 로 시작하는 수식의 값. 못 내면 FormulaError */
export function evaluateFormula(formula: string, cells: FormulaCells): number {
  if (!formula.startsWith("=")) throw new FormulaError({ kind: "syntax" });
  const parser = new Parser(tokenize(formula.slice(1), 1), cells);
  return parser.parse();
}

const BINARY_LEVELS: readonly (readonly Operator[])[] = [["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/"]];

class Parser {
  private index = 0;

  constructor(
    private readonly tokens: readonly FormulaToken[],
    private readonly cells: FormulaCells,
  ) {}

  parse(): number {
    if (this.tokens.length === 0) throw new FormulaError({ kind: "syntax" });
    const value = this.binary(0);
    if (this.index < this.tokens.length) throw new FormulaError({ kind: "syntax" });
    return value;
  }

  private peek(): FormulaToken | undefined {
    return this.tokens[this.index];
  }

  private binary(level: number): number {
    if (level === BINARY_LEVELS.length) return this.unary();
    const operators = BINARY_LEVELS[level]!;
    let left = this.binary(level + 1);
    for (;;) {
      const token = this.peek();
      if (token?.kind !== "operator" || !operators.includes(token.operator)) return left;
      this.index += 1;
      left = apply(token.operator, left, this.binary(level + 1));
    }
  }

  private unary(): number {
    const token = this.peek();
    if (token?.kind === "operator" && (token.operator === "-" || token.operator === "+" || token.operator === "~")) {
      this.index += 1;
      const value = this.unary();
      if (token.operator === "-") return -value;
      if (token.operator === "~") return Number(~whole(value));
      return value;
    }
    return this.primary();
  }

  private primary(): number {
    const token = this.peek();
    this.index += 1;
    switch (token?.kind) {
      case "number":
        return token.value;
      case "reference":
        return this.cells.number(token.address.row, token.address.column);
      case "deleted":
        throw new FormulaError({ kind: "deletedReference" });
      case "range":
        throw new FormulaError({ kind: "rangeOutsideSum" });
      case "open": {
        const value = this.binary(0);
        this.expect("close");
        return value;
      }
      case "function":
        return this.call(token.name);
      default:
        throw new FormulaError({ kind: "syntax" });
    }
  }

  private call(name: string): number {
    if (name !== "SUM") throw new FormulaError({ kind: "unknownFunction", name });
    this.expect("open");
    let total = 0;
    if (this.peek()?.kind === "close") {
      this.index += 1;
      return total;
    }
    for (;;) {
      const token = this.peek();
      if (token?.kind === "range") {
        this.index += 1;
        for (const value of this.cells.range(token.from, token.to)) total += value;
      } else total += this.binary(0);
      const next = this.peek();
      this.index += 1;
      if (next?.kind === "close") return total;
      if (next?.kind !== "comma") throw new FormulaError({ kind: "syntax" });
    }
  }

  private expect(kind: "open" | "close"): void {
    if (this.peek()?.kind !== kind) throw new FormulaError({ kind: "syntax" });
    this.index += 1;
  }
}

/** 비트 연산은 정수만. 53비트 안의 정수를 BigInt 로 셈한다 */
function whole(value: number): bigint {
  if (!Number.isSafeInteger(value)) throw new FormulaError({ kind: "bitwiseNotInteger" });
  return BigInt(value);
}

function shiftAmount(value: number): bigint {
  if (!Number.isInteger(value) || value < 0 || value > 53) throw new FormulaError({ kind: "shiftRange" });
  return BigInt(value);
}

function apply(operator: Operator, left: number, right: number): number {
  switch (operator) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    case "/":
      if (right === 0) throw new FormulaError({ kind: "divideByZero" });
      return left / right;
    case "&":
      return Number(whole(left) & whole(right));
    case "|":
      return Number(whole(left) | whole(right));
    case "^":
      return Number(whole(left) ^ whole(right));
    case "<<":
      return Number(whole(left) << shiftAmount(right));
    case ">>":
      return Number(whole(left) >> shiftAmount(right));
    case "~":
      throw new FormulaError({ kind: "syntax" });
  }
}

