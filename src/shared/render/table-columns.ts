/**
 * 표 열 너비. 표는 늘 본문 폭이고, 열 너비는 칸의 data-width(쉼표로 나눈 % 정수, 합 100)에 둔다.
 * 편집기와 내보내기가 같은 규칙으로 너비를 정한다.
 */

/** "30,20" → [30, 20]. 형식이 틀리면 null */
export function parseColumnWidths(value: string | null | undefined): number[] | null {
  if (value === null || value === undefined || !/^\d+(,\d+)*$/.test(value)) return null;
  return value.split(",").map(Number);
}

/**
 * 열마다 아는 너비(없으면 null)를 합 100 인 정수 % 로 맞춘다.
 * 모르는 열(새로 더한 열)은 아는 열의 평균을 받는다. 하나도 모르면 null — 모든 열이 같은 폭이다.
 */
export function columnPercents(widths: readonly (number | null)[]): number[] | null {
  const known = widths.filter((width): width is number => width !== null && width > 0);
  if (known.length === 0) return null;
  const average = known.reduce((sum, width) => sum + width, 0) / known.length;
  return roundToHundred(widths.map((width) => (width !== null && width > 0 ? width : average)));
}

/** 비율을 합이 정확히 100 인 정수로(큰 나머지부터 1씩). 열마다 최소 1 */
export function roundToHundred(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (weights.length === 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (weight / total) * 100);
  const result = exact.map((value) => Math.max(1, Math.floor(value)));
  let rest = 100 - result.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact.map((value, index) => ({ index, remainder: value - Math.floor(value) })).sort((a, b) => b.remainder - a.remainder);
  for (let step = 0; rest > 0; step += 1, rest -= 1) result[byRemainder[step % byRemainder.length]!.index]! += 1;
  while (rest < 0) {
    const widest = result.indexOf(Math.max(...result));
    result[widest]! -= 1;
    rest += 1;
  }
  return result;
}
