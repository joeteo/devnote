import type { HIGHLIGHT_COLORS } from "@shared/schema/index.js";

/** 서식 선택지. 저장되는 값이 곧 여기 값이므로 바꾸면 기존 노트와 어긋난다. */

export interface ColorChoice {
  readonly name: string;
  readonly value: string;
}

/** 설계서 5.3절 팔레트. 표시 도구와 글자색이 같은 24색을 쓴다. */
export const TEXT_COLOR_ROWS: readonly (readonly ColorChoice[])[] = [
  [
    { name: "빨강", value: "#f03e3e" },
    { name: "주황", value: "#f76707" },
    { name: "노랑", value: "#fcc419" },
    { name: "초록", value: "#37b24d" },
    { name: "파랑", value: "#1c7ed6" },
    { name: "보라", value: "#7048e8" },
    { name: "검정", value: "#212529" },
    { name: "흰색", value: "#ffffff" },
  ],
  [
    { name: "형광노랑", value: "#ffe600" },
    { name: "형광연두", value: "#94d82d" },
    { name: "형광분홍", value: "#f06595" },
    { name: "하늘", value: "#22b8cf" },
    { name: "청록", value: "#0ca678" },
    { name: "진홍", value: "#c2255c" },
    { name: "남색", value: "#364fc7" },
    { name: "회색", value: "#868e96" },
  ],
  [
    { name: "연한빨강", value: "#ffc9c9" },
    { name: "연한주황", value: "#ffd8a8" },
    { name: "연한노랑", value: "#ffec99" },
    { name: "연한연두", value: "#d8f5a2" },
    { name: "연한초록", value: "#96f2d7" },
    { name: "연한하늘", value: "#a5d8ff" },
    { name: "연한보라", value: "#d0bfff" },
    { name: "연한분홍", value: "#fcc2d7" },
  ],
];

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const HIGHLIGHT_CHOICES: readonly { readonly color: HighlightColor; readonly name: string }[] = [
  { color: "yellow", name: "노랑" },
  { color: "green", name: "초록" },
  { color: "blue", name: "파랑" },
  { color: "pink", name: "분홍" },
  { color: "gray", name: "회색" },
];

export interface FontChoice {
  readonly name: string;
  /** null 이면 기본 글꼴. style 을 남기지 않는다. */
  readonly family: string | null;
}

export const FONT_CHOICES: readonly FontChoice[] = [
  { name: "고딕", family: null },
  { name: "명조", family: "Noto Serif KR, serif" },
  { name: "코딩", family: "D2Coding, monospace" },
];

export const DEFAULT_FONT_SIZE = 15;
export const FONT_SIZES: readonly number[] = [11, 13, 15, 16, 19, 24, 28];
