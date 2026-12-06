import { HIGHLIGHT_COLORS } from "@shared/schema/index.js";

/** 서식 선택지. 저장되는 값이 곧 여기 값이므로 바꾸면 기존 노트와 어긋난다. 화면 이름은 editorText().colorName 이 정한다. */

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export interface ColorChoice {
  /** 이름을 찾는 열쇠. 형광과 같은 계열이다 */
  readonly color: HighlightColor;
  readonly value: string;
}

/**
 * 글자색 11색. 형광 11색과 같은 계열·순서로 짝을 이룬다(노션처럼 진한 글자색 · 연한 바탕).
 * 맨 앞의 기본색(색 없음)은 테마의 글자색이다. 라이트·다크 어디서나 읽히는 중간 밝기를 쓴다.
 */
export const TEXT_COLORS: readonly ColorChoice[] = [
  { color: "gray", value: "#868e96" },
  { color: "brown", value: "#a0714f" },
  { color: "red", value: "#f03e3e" },
  { color: "orange", value: "#f76707" },
  { color: "yellow", value: "#f08c00" },
  { color: "lime", value: "#74b816" },
  { color: "green", value: "#37b24d" },
  { color: "teal", value: "#0ca678" },
  { color: "blue", value: "#1c7ed6" },
  { color: "purple", value: "#7048e8" },
  { color: "pink", value: "#e64980" },
];

export const HIGHLIGHT_CHOICES: readonly HighlightColor[] = HIGHLIGHT_COLORS;

/**
 * 문단 스타일. 블로그 편집기처럼 "제목 1·2·3 / 본문" 으로 보인다.
 * 노트 제목이 h1 이므로 본문 제목은 h2 부터 저장한다. 저장 태그는 사용자에게 보이지 않는다.
 */
export interface BlockStyleChoice {
  /** 화면 이름의 메시지 항목 */
  readonly label: "heading1" | "heading2" | "heading3" | "normalText";
  /** 서식 막대 단추에 보이는 짧은 이름의 메시지 항목. 단추가 한 줄에 들어가게 한다 */
  readonly buttonLabel: "heading1Button" | "heading2Button" | "heading3Button" | "normalTextButton";
  /** null 이면 본문(p). */
  readonly level: 2 | 3 | 4 | null;
  readonly shortcut: string;
}

export const BLOCK_STYLES: readonly BlockStyleChoice[] = [
  { label: "heading1", buttonLabel: "heading1Button", level: 2, shortcut: "Ctrl+Alt+1" },
  { label: "heading2", buttonLabel: "heading2Button", level: 3, shortcut: "Ctrl+Alt+2" },
  { label: "heading3", buttonLabel: "heading3Button", level: 4, shortcut: "Ctrl+Alt+3" },
  { label: "normalText", buttonLabel: "normalTextButton", level: null, shortcut: "Ctrl+Alt+4" },
];
