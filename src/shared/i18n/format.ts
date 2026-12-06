import { activeLocale } from "./active-locale.js";
import type { Locale } from "./locales.js";

/**
 * 언어에 따라 모양이 바뀌는 값(날짜·시각·숫자·목록)과 이름 정렬. 문구 속에 직접 조립하지 않고 여기를 거친다.
 * 결과는 지금 화면 언어를 따른다.
 */

const collators = new Map<Locale, Intl.Collator>();

/** 사람에게 보이는 이름의 정렬(숫자는 크기대로: "노트 2" < "노트 10") */
export function compareText(a: string, b: string): number {
  const locale = activeLocale();
  let collator = collators.get(locale);
  if (collator === undefined) {
    collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
    collators.set(locale, collator);
  }
  return collator.compare(a, b);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(activeLocale()).format(value);
}

/** "Dec 2" · "12월 2일". withYear 면 연도까지, withWeekday 면 요일까지 */
export function formatDate(date: Date, options: { readonly withYear?: boolean; readonly withWeekday?: boolean } = {}): string {
  return new Intl.DateTimeFormat(activeLocale(), {
    month: "short",
    day: "numeric",
    ...(options.withYear === true ? { year: "numeric" } : {}),
    ...(options.withWeekday === true ? { weekday: "short" } : {}),
  }).format(date);
}

/** 24시간 "14:20". 개발 노트의 기록 시각이라 언어와 관계없이 같은 모양으로 둔다 */
export function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "a, b, and c" · "a, b, c" */
export function formatList(items: readonly string[], type: "conjunction" | "disjunction" = "conjunction"): string {
  return new Intl.ListFormat(activeLocale(), { type }).format(items);
}
