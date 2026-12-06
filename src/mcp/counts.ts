/** 개수와 이름("1 note" · "3 notes"). 도구 결과의 개수 표기 */
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
