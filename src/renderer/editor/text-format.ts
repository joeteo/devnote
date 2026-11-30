import type { HIGHLIGHT_COLORS } from "@shared/schema/index.js";

/** 서식 선택지. 저장되는 값이 곧 여기 값이므로 바꾸면 기존 노트와 어긋난다. */

export interface ColorChoice {
  readonly name: string;
  readonly value: string;
}

/**
 * 글자색 11색. 형광 11색과 같은 계열·순서로 짝을 이룬다(노션처럼 진한 글자색 · 연한 바탕).
 * 맨 앞의 기본색(색 없음)은 테마의 글자색이다. 라이트·다크 어디서나 읽히는 중간 밝기를 쓴다.
 */
export const TEXT_COLORS: readonly ColorChoice[] = [
  { name: "회색", value: "#868e96" },
  { name: "갈색", value: "#a0714f" },
  { name: "빨강", value: "#f03e3e" },
  { name: "주황", value: "#f76707" },
  { name: "노랑", value: "#f08c00" },
  { name: "연두", value: "#74b816" },
  { name: "초록", value: "#37b24d" },
  { name: "청록", value: "#0ca678" },
  { name: "파랑", value: "#1c7ed6" },
  { name: "보라", value: "#7048e8" },
  { name: "분홍", value: "#e64980" },
];

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const HIGHLIGHT_CHOICES: readonly { readonly color: HighlightColor; readonly name: string }[] = [
  { color: "gray", name: "회색" },
  { color: "brown", name: "갈색" },
  { color: "red", name: "빨강" },
  { color: "orange", name: "주황" },
  { color: "yellow", name: "노랑" },
  { color: "lime", name: "연두" },
  { color: "green", name: "초록" },
  { color: "teal", name: "청록" },
  { color: "blue", name: "파랑" },
  { color: "purple", name: "보라" },
  { color: "pink", name: "분홍" },
];

/**
 * 문단 스타일. 블로그 편집기처럼 "제목 1·2·3 / 본문" 으로 보인다.
 * 노트 제목이 h1 이므로 본문 제목은 h2 부터 저장한다. 저장 태그는 사용자에게 보이지 않는다.
 */
export interface BlockStyleChoice {
  readonly name: string;
  /** null 이면 본문(p). */
  readonly level: 2 | 3 | 4 | null;
  readonly shortcut: string;
}

export const BLOCK_STYLES: readonly BlockStyleChoice[] = [
  { name: "제목 1", level: 2, shortcut: "Ctrl+Alt+1" },
  { name: "제목 2", level: 3, shortcut: "Ctrl+Alt+2" },
  { name: "제목 3", level: 4, shortcut: "Ctrl+Alt+3" },
  { name: "본문", level: null, shortcut: "Ctrl+Alt+4" },
];
