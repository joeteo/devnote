import { describe, expect, it } from "vitest";
import {
  PLAIN_NUMBER_FORMAT,
  TableSheet,
  formatCellNumber,
  formulaAfterDelete,
  formulaAfterInsert,
  parseCellNumber,
  shiftFormula,
  shownDecimals,
  type NumberFormat,
  type SheetCellInput,
} from "@shared/table-formula/index.js";

function cell(text: string, extra: Partial<SheetCellInput> = {}): SheetCellInput {
  return { text, formula: null, value: null, format: PLAIN_NUMBER_FORMAT, rowspan: 1, colspan: 1, ...extra };
}
function formula(source: string, format: NumberFormat = PLAIN_NUMBER_FORMAT): SheetCellInput {
  return cell("", { formula: source, format });
}
const hex: NumberFormat = { comma: false, decimals: null, hex: true, digits: null };

describe("표 수식 계산", () => {
  it("칸 주소·사칙연산·괄호·앞의 - 를 계산하고 머리글 행을 1행으로 센다", () => {
    const sheet = new TableSheet([[cell("수량"), cell("단가"), cell("금액")], [cell("3"), cell("1,500"), formula("=-(A2*B2)+10")]], "#오류");
    expect(sheet.result(1, 2)).toMatchObject({ display: "-4490", number: -4490, problem: null });
  });

  it("SUM 범위는 합친 칸을 한 번만 세고 빈 칸·글자 칸은 건너뛴다", () => {
    const sheet = new TableSheet([[cell("1", { rowspan: 2 }), cell("2")], [cell("x")], [cell(""), cell(""), formula("=SUM(A1:B3)")]], "#오류");
    expect(sheet.result(2, 2).number).toBe(3);
  });

  it("16진수·2진수와 비트 연산으로 바이트를 합친다", () => {
    const sheet = new TableSheet([[cell("0x1F"), cell("0x34"), formula("=(A1<<8)|B1", hex), formula("=0b1010 & ~0x2 ^ 1")]], "#오류");
    expect(sheet.result(0, 2)).toMatchObject({ display: "0x1F34", number: 0x1f34 });
    expect(sheet.result(0, 3).number).toBe((0b1010 & ~0x2) ^ 1);
  });

  it("오류마다 까닭을 남기고, 가리킨 칸의 오류는 그 칸 주소로 알린다", () => {
    const sheet = new TableSheet(
      [[formula("=1/0"), cell("3.3V"), formula("=B1+1"), formula("=D1"), formula("=Z9"), formula("=A1"), formula("=1.5&1"), formula("=AVG(1)"), formula("=A1:B1")]],
      "#오류",
    );
    const kinds = Array.from({ length: 9 }, (_, index) => sheet.result(0, index).problem?.kind ?? null);
    expect(kinds).toEqual([
      "divideByZero",
      null,
      "notNumber",
      "cycle",
      "outside",
      "errorIn",
      "bitwiseNotInteger",
      "unknownFunction",
      "rangeOutsideSum",
    ]);
    expect(sheet.result(0, 0).display).toBe("#오류");
  });

  it("서로 가리키는 두 칸은 둘 다 순환 오류다", () => {
    const sheet = new TableSheet([[formula("=B1"), formula("=A1")]], "#오류");
    expect(sheet.result(0, 0).problem?.kind).toBe("cycle");
    expect(sheet.result(0, 1).problem?.kind).toBe("cycle");
  });

  it("서식을 입힌 친 숫자는 원래 값을 보이는 모양만 바꾼다", () => {
    const sheet = new TableSheet([[cell("3.14", { value: "3.14159", format: { comma: false, decimals: 2, hex: false, digits: null } }), formula("=A1*2")]], "#오류");
    expect(sheet.result(0, 0).display).toBe("3.14");
    expect(sheet.result(0, 1).number).toBeCloseTo(6.28318);
  });
});

describe("숫자 읽기와 서식", () => {
  it("쉼표·16진수·2진수를 읽고 단위가 붙은 글은 숫자가 아니다", () => {
    expect([parseCellNumber("1,500,000"), parseCellNumber("-0x1f"), parseCellNumber("0b101"), parseCellNumber(" .5 "), parseCellNumber("3.3V"), parseCellNumber("1,50")]).toEqual([
      1500000,
      -31,
      5,
      0.5,
      null,
      null,
    ]);
  });

  it("기본은 여섯째 자리에서 반올림하고, 쉼표·소수 자리·16진수를 고른 대로 보인다", () => {
    expect(formatCellNumber(0.1 + 0.2, PLAIN_NUMBER_FORMAT)).toBe("0.3");
    expect(formatCellNumber(1234567.891, { comma: true, decimals: 2, hex: false, digits: null })).toBe("1,234,567.89");
    expect(formatCellNumber(-255, hex)).toBe("-0xFF");
    // 친 16진수는 친 자리 수를 지킨다
    expect(formatCellNumber(0, hex, 2)).toBe("0x00");
    expect(formatCellNumber(0x1f, hex, 4)).toBe("0x001F");
    // 자리 수를 정했으면 친 자리 수보다 그것을 따른다
    expect(formatCellNumber(0x1f, { ...hex, digits: 4 }, 2)).toBe("0x001F");
    expect(formatCellNumber(0x1f34, { ...hex, digits: 2 })).toBe("0x1F34");
    expect(() => formatCellNumber(1.5, hex)).toThrow();
    expect(shownDecimals(1 / 3)).toBe(6);
  });
});

describe("주소 고치기", () => {
  it("아래로 채우기는 $ 없는 쪽만 민다", () => {
    expect(shiftFormula("=B2*C2 + $C$1 + SUM(B$2:B2)", 1, 0)).toBe("=B3*C3 + $C$1 + SUM(B$2:B3)");
    expect(shiftFormula("=A1", -1, 0)).toBe("=#REF!");
  });

  it("행을 넣으면 그 뒤를 가리키던 주소를 $ 와 상관없이 민다", () => {
    expect(formulaAfterInsert("=A1+$A$3+SUM(A2:A4)", "row", 1, 2)).toBe("=A1+$A$5+SUM(A4:A6)");
  });

  it("행을 지우면 지운 칸은 #REF!, 범위는 남은 만큼 줄인다", () => {
    expect(formulaAfterDelete("=A2+A4+SUM(A1:A3)+SUM(A2:A2)", "row", 1, 1)).toBe("=#REF!+A3+SUM(A1:A2)+SUM(#REF!)");
    expect(formulaAfterDelete("=SUM(B1:D1)", "column", 1, 1)).toBe("=SUM(B1:C1)");
  });
});
