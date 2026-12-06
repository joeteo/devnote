import type { VersionAuthor } from "@shared/ipc/contract.js";
import { formatDate, formatTime } from "@shared/i18n/index.js";
import { historyText } from "./messages/index.js";

/** 버전·휴지통 창의 날짜·주체 글자 */

const AUTHOR_MESSAGE = {
  user: "authorYou",
  ai: "authorAi",
  external: "authorExternal",
  restore: "authorRestore",
} as const satisfies Readonly<Record<VersionAuthor, string>>;

export function authorLabel(author: VersionAuthor): string {
  return historyText()[AUTHOR_MESSAGE[author]];
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayOf(iso: string, now: Date, withWeekday: boolean): string {
  const date = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const text = historyText();
  if (days === 0) return text.today;
  if (days === 1) return text.yesterday;
  return date.getFullYear() === now.getFullYear() ? formatDate(date, { withWeekday }) : formatDate(date, { withYear: true });
}

/** "오늘" · "어제" · "12월 2일 (화)" · 올해가 아니면 "2025년 12월 2일" */
export function dayLabel(iso: string, now = new Date()): string {
  return dayOf(iso, now, true);
}

/** "14:20" */
export function timeLabel(iso: string): string {
  return formatTime(new Date(iso));
}

/** 알림에 쓰는 버전 이름: "오늘 14:20", "12월 3일 14:20" */
export function versionName(iso: string, now = new Date()): string {
  return historyText().versionName(dayOf(iso, now, false), timeLabel(iso));
}
