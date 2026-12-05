import type { VersionAuthor } from "@shared/ipc/contract.js";

/** 버전·휴지통 창의 날짜·주체 글자 */

export const AUTHOR_LABEL: Readonly<Record<VersionAuthor, string>> = {
  user: "나",
  ai: "AI",
  external: "외부 프로그램",
  restore: "되돌림",
};

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "오늘" · "어제" · "12월 2일 (화)" · 올해가 아니면 "2025년 12월 2일" */
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return "오늘";
  if (days === 1) return "어제";
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === now.getFullYear() ? `${day} (${WEEKDAYS[date.getDay()]})` : `${date.getFullYear()}년 ${day}`;
}

/** "14:20" */
export function timeLabel(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** 알림에 쓰는 버전 이름: "오늘 14:20", "12월 3일 14:20" */
export function versionName(iso: string, now = new Date()): string {
  const day = dayLabel(iso, now).replace(/ \(.\)$/, "");
  return `${day} ${timeLabel(iso)}`;
}

/** "방금" · "5분 전" · "3시간 전" · "어제" · "4일 전" */
export function agoLabel(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
  return days <= 1 ? "어제" : `${days}일 전`;
}
