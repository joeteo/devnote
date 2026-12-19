import { formulaText } from "./messages/index.js";
import { cellConditionMet, parseCellCondition } from "./cell-condition.js";
import { MAX_DECIMALS, MAX_HEX_DIGITS, type NumberFormat } from "./number-format.js";
import { TableSheet, type SheetCellInput } from "./table-sheet.js";

/** 칸 속성(data-comma·data-decimals·data-hex·data-digits)의 숫자 서식 */
export function numberFormatOf(attribute: (name: string) => string | null): NumberFormat {
  const decimals = attribute("data-decimals");
  const count = decimals === null ? NaN : Number(decimals);
  const digits = Number(attribute("data-digits") ?? NaN);
  return {
    comma: attribute("data-comma") === "on",
    decimals: Number.isInteger(count) && count >= 0 && count <= MAX_DECIMALS ? count : null,
    hex: attribute("data-hex") === "on",
    digits: Number.isInteger(digits) && digits >= 1 && digits <= MAX_HEX_DIGITS ? digits : null,
  };
}

function spanOf(cell: Element, name: string): number {
  const value = Number(cell.getAttribute(name));
  return Number.isInteger(value) && value > 0 ? value : 1;
}

function inputOf(cell: Element): SheetCellInput {
  const formula = cell.getAttribute("data-formula");
  return {
    text: cell.textContent ?? "",
    formula: formula !== null && formula.startsWith("=") ? formula : null,
    value: cell.getAttribute("data-value"),
    format: numberFormatOf((name) => cell.getAttribute(name)),
    rowspan: spanOf(cell, "rowspan"),
    colspan: spanOf(cell, "colspan"),
  };
}

/** 저장 HTML 표의 수식·서식 칸 글을 계산한 결과로 바꾼다. 저장한 칸 글은 늘 보이는 결과다 */
export function writeTableResults(table: Element): void {
  const rows = Array.from(table.querySelectorAll("tr")).map((row) => Array.from(row.children).filter((cell) => cell.tagName === "TD" || cell.tagName === "TH"));
  if (!rows.some((cells) => cells.some((cell) => cell.hasAttribute("data-formula") || cell.hasAttribute("data-value") || cell.hasAttribute("data-when")))) return;
  const sheet = new TableSheet(rows.map((cells) => cells.map(inputOf)), formulaText().errorLabel);
  rows.forEach((cells, row) =>
    cells.forEach((cell, index) => {
      const { display, number } = sheet.result(row, index);
      if (display !== null && cell.textContent !== display) cell.textContent = display;
      const condition = parseCellCondition(cell.getAttribute("data-when") ?? "");
      if (condition !== null && cellConditionMet(condition, number, cell.textContent ?? "")) cell.setAttribute("data-when-hit", "on");
      else cell.removeAttribute("data-when-hit");
    }),
  );
}
