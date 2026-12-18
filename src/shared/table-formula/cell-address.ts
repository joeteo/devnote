/** 표 칸 주소(A1). 행·열은 0 부터 센다. 행은 머리글 행을 넣어 위에서부터 센다 */
export interface CellAddress {
  readonly row: number;
  readonly column: number;
  /** $ 가 붙어 아래로 채우기·정렬에도 그대로인 쪽 */
  readonly rowAbsolute: boolean;
  readonly columnAbsolute: boolean;
}

/** 0 → A, 25 → Z, 26 → AA */
export function columnLetters(index: number): string {
  let rest = index + 1;
  let letters = "";
  while (rest > 0) {
    const digit = (rest - 1) % 26;
    letters = String.fromCharCode(65 + digit) + letters;
    rest = Math.floor((rest - 1) / 26);
  }
  return letters;
}

function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

const ADDRESS_PATTERN = /^(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,4})$/;

export function parseAddress(text: string): CellAddress | null {
  const match = ADDRESS_PATTERN.exec(text);
  if (match === null) return null;
  return { columnAbsolute: match[1] === "$", column: columnIndex(match[2]!), rowAbsolute: match[3] === "$", row: Number(match[4]) - 1 };
}

export function formatAddress(address: CellAddress): string {
  return `${address.columnAbsolute ? "$" : ""}${columnLetters(address.column)}${address.rowAbsolute ? "$" : ""}${address.row + 1}`;
}

/** $ 없이 읽는 주소(오류 문구·칸 누르기로 넣는 주소) */
export function plainAddress(row: number, column: number): string {
  return `${columnLetters(column)}${row + 1}`;
}
