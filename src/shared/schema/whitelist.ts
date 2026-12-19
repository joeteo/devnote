import type { ChildPolicy, ElementRule } from "./types.js";

export const CALLOUT_KINDS = ["info", "summary", "tip", "important", "warn", "danger"] as const;
/** 형광·표 칸 배경 11색. 글자색 11색과 같은 계열·순서로 짝을 이룬다(노션처럼) */
export const HIGHLIGHT_COLORS = ["gray", "brown", "red", "orange", "yellow", "lime", "green", "teal", "blue", "purple", "pink"] as const;
export const ALLOWED_STYLE_PROPERTIES = [
  "color",
  "background-color",
  "font-size",
  "font-family",
] as const;

export const NOTE_ID_PATTERN = /^n_[0-9a-f]{12}$/;
export const IMAGE_ID_PATTERN = /^img_[0-9a-f]{12}$/;
export const DIAGRAM_ID_PATTERN = /^dg_[0-9a-f]{12}$/;
export const HEADING_ID_PATTERN = /^h_[0-9a-f]{12}$/;
export const CODE_LANGUAGE_PATTERN = /^[a-z0-9+#.-]{1,24}$/;
export const FIGURE_GROUP_SIZES = ["2", "3"] as const;

/** 이미지·다이어그램 표시 폭(본문 폭 대비 %). 없으면 원래 크기(본문보다 크면 본문 폭) */
export const FIGURE_WIDTH_MIN = 20;
export const FIGURE_WIDTH_MAX = 100;
/** 다이어그램을 그리는 엔진. 코드는 figure 안 pre>code 에 그 언어로 둔다. */
export const DIAGRAM_ENGINES = ["mermaid", "wavedrom"] as const;

/** 문단·제목 정렬. 왼쪽이 기본이라 저장하지 않는다. */
export const BLOCK_ALIGNMENTS = ["center", "right"] as const;
/** 노트 페이지 방향(article data-page). 세로가 기본이라 값을 쓰지 않는다 */
export const PAGE_ORIENTATIONS = ["landscape"] as const;
/** 페이지 구분 표시를 켠 노트(설계서 9.1). 꺼짐은 적지 않는다 */
export const PAGE_VIEWS = ["on"] as const;
/** AI 에게 숨긴 노트(article data-ai). 보이는 노트는 값을 쓰지 않는다 */
export const AI_VISIBILITIES = ["hidden"] as const;

/** 표 칸 세로 맞춤. 위가 기본이라 저장하지 않는다. */
export const CELL_VERTICAL_ALIGNMENTS = ["middle", "bottom"] as const;

/** 표 칸 숫자 서식 켜기(천 단위 쉼표·16진수). 꺼짐은 적지 않는다 */
export const CELL_NUMBER_FLAGS = ["on"] as const;

/** 머리글 칸의 정렬 표시(오름·내림) */
export const CELL_SORT_DIRECTIONS = ["asc", "desc"] as const;

/**
 * 표 칸: 병합(colspan·rowspan), 정렬, 세로 맞춤, 배경색(형광과 같은 11색), 열 너비(표 폭 대비 %, 병합 칸은 쉼표로 나열),
 * 수식(data-formula)·서식을 입힌 친 숫자(data-value)와 숫자 서식(data-comma·data-decimals·data-hex·data-digits), 조건부 색(data-when·data-when-bg, 맞으면 data-when-hit), 머리글의 정렬 표시(data-sort). 칸 글은 보이는 결과다
 */
const TABLE_CELL_ATTRIBUTES = [
  "colspan",
  "rowspan",
  "data-align",
  "data-valign",
  "data-bg",
  "data-width",
  "data-formula",
  "data-value",
  "data-comma",
  "data-decimals",
  "data-hex",
  "data-digits",
  "data-when",
  "data-when-bg",
  "data-when-hit",
  "data-sort",
];

/** 인라인 요소 키 */
export const INLINE_KEYS = [
  "strong",
  "em",
  "u",
  "s",
  "code",
  "br",
  "a",
  "mark",
  "span[style]",
  "span[data-math]",
  "sup[data-fn]",
  "sup",
  "sub",
] as const;

const inline: ChildPolicy = { kind: "inline" };
const blocks: ChildPolicy = { kind: "blocks" };
const empty: ChildPolicy = { kind: "empty" };
const text: ChildPolicy = { kind: "text" };

/** 본문 요소 규칙. 속성 배열의 순서가 직렬화 순서다. */
export const ELEMENT_RULES: Readonly<Record<string, ElementRule>> = {
  article: {
    attributes: ["data-id", "data-created", "data-updated", "data-page", "data-page-view", "data-ai"],
    requiredAttributes: ["data-id"],
    children: blocks,
    block: true,
  },

  h1: { attributes: [], children: inline, block: true },
  h2: { attributes: ["data-align", "data-id"], children: inline, block: true },
  h3: { attributes: ["data-align", "data-id"], children: inline, block: true },
  h4: { attributes: ["data-align", "data-id"], children: inline, block: true },
  p: { attributes: ["data-align"], children: inline, block: true },
  hr: { attributes: ["data-color"], children: empty, block: true },

  ul: { attributes: [], children: { kind: "elements", allowed: ["li"] }, block: true },
  ol: { attributes: ["start"], children: { kind: "elements", allowed: ["li"] }, block: true },
  li: {
    attributes: ["data-checked"],
    children: { kind: "mixed", blocks: ["ul", "ol"] },
    block: true,
  },

  blockquote: { attributes: [], children: blocks, block: true },

  /** data-line-numbers: 줄 번호를 보이는 코드블록 */
  pre: { attributes: ["data-line-numbers"], children: { kind: "elements", allowed: ["code"] }, block: true },
  code: { attributes: ["data-lang"], children: text, block: false },

  table: {
    attributes: [],
    children: { kind: "elements", allowed: ["thead", "tbody"] },
    block: true,
  },
  thead: { attributes: [], children: { kind: "elements", allowed: ["tr"] }, block: true },
  tbody: { attributes: [], children: { kind: "elements", allowed: ["tr"] }, block: true },
  tr: { attributes: [], children: { kind: "elements", allowed: ["th", "td"] }, block: true },
  th: { attributes: TABLE_CELL_ATTRIBUTES, children: inline, block: true },
  td: { attributes: TABLE_CELL_ATTRIBUTES, children: inline, block: true },

  figure: {
    attributes: ["data-img", "data-width"],
    requiredAttributes: ["data-img"],
    children: { kind: "elements", allowed: ["img", "figcaption"] },
    block: true,
  },
  /** 다이어그램. 코드(pre>code)가 정본이고 그림은 보일 때 그린다. */
  "figure[data-diagram]": {
    attributes: ["data-diagram", "data-id", "data-width"],
    requiredAttributes: ["data-diagram"],
    children: { kind: "elements", allowed: ["pre", "figcaption"] },
    block: true,
  },
  img: {
    attributes: ["src", "width", "height", "alt"],
    requiredAttributes: ["src"],
    children: empty,
    block: true,
  },
  figcaption: { attributes: [], children: inline, block: true },

  "div[data-figgroup]": {
    attributes: ["data-figgroup"],
    requiredAttributes: ["data-figgroup"],
    children: { kind: "elements", allowed: ["figure"] },
    block: true,
  },
  "div[data-callout]": {
    attributes: ["data-callout"],
    requiredAttributes: ["data-callout"],
    children: blocks,
    block: true,
  },
  /** 접기 글. 제목(summary) 하나 뒤에 블록. 펼침 상태는 저장하지 않는다 */
  details: { attributes: [], children: { kind: "titledBlocks", title: "summary" }, block: true },
  summary: { attributes: [], children: text, block: true },
  /** 페이지 나누기. 그 아래 내용은 PDF·인쇄에서 다음 페이지부터 시작한다 */
  "div[data-page-break]": {
    attributes: ["data-page-break"],
    requiredAttributes: ["data-page-break"],
    children: empty,
    block: true,
  },
  /** 저장 시 내용은 비어 있다. LaTeX 원문이 진실이고 렌더는 표시 시점에 한다. */
  "div[data-math]": {
    attributes: ["data-math"],
    requiredAttributes: ["data-math"],
    children: empty,
    block: true,
  },
  "section[data-footnotes]": {
    attributes: ["data-footnotes"],
    children: { kind: "elements", allowed: ["ol"] },
    block: true,
  },

  strong: { attributes: [], children: inline, block: false },
  em: { attributes: [], children: inline, block: false },
  u: { attributes: [], children: inline, block: false },
  s: { attributes: [], children: inline, block: false },
  br: { attributes: [], children: empty, block: false },
  /** data-button: 버튼 모양으로 보이는 링크 */
  a: {
    attributes: ["data-button", "data-file", "href"],
    requiredAttributes: ["href"],
    children: inline,
    block: false,
  },
  mark: {
    attributes: ["data-color"],
    requiredAttributes: ["data-color"],
    children: inline,
    block: false,
  },
  "span[style]": {
    attributes: ["style"],
    requiredAttributes: ["style"],
    children: inline,
    block: false,
  },
  "span[data-math]": {
    attributes: ["data-math"],
    requiredAttributes: ["data-math"],
    children: empty,
    block: false,
  },
  "sup[data-fn]": {
    attributes: ["data-fn"],
    requiredAttributes: ["data-fn"],
    children: text,
    block: false,
  },
  /** 위첨자·아래첨자(2¹⁰, V_CC). 속성 없는 sup 이 위첨자, data-fn 이 있으면 각주 참조다 */
  sup: { attributes: [], children: inline, block: false },
  sub: { attributes: [], children: inline, block: false },
};

/** 각주 영역 전용 규칙. 본문 li 와 달리 id 가 필수다. */
export const FOOTNOTE_ELEMENT_RULES: Readonly<Record<string, ElementRule>> = {
  ol: { attributes: [], children: { kind: "elements", allowed: ["li"] }, block: true },
  li: {
    attributes: ["id"],
    requiredAttributes: ["id"],
    children: inline,
    block: true,
  },
};

/** article 직계에 올 수 있는 블록 */
export const BLOCK_KEYS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "p",
  "ul",
  "ol",
  "blockquote",
  "pre",
  "table",
  "figure",
  "figure[data-diagram]",
  "div[data-figgroup]",
  "div[data-callout]",
  "details",
  "div[data-math]",
  "div[data-page-break]",
  "section[data-footnotes]",
  "hr",
] as const;

/** 인라인을 담는 문맥은 공백 텍스트도 의미를 가진다. */
export function policyKeepsWhitespace(policy: ChildPolicy): boolean {
  const kind = policy.kind;
  return kind === "inline" || kind === "text" || kind === "mixed";
}

const VOID_TAGS = new Set(["img", "br", "hr"]);

export function isVoidTag(tagName: string): boolean {
  return VOID_TAGS.has(tagName);
}

export function isInlineKey(key: string): boolean {
  return (INLINE_KEYS as readonly string[]).includes(key);
}

export function isBlockKey(key: string): boolean {
  return (BLOCK_KEYS as readonly string[]).includes(key);
}

/**
 * 태그명과 속성으로 화이트리스트 키를 찾는다.
 * div·span·section 은 구분 속성에 따라 역할이 갈리므로 키가 나뉜다.
 * 해석할 수 없으면 null.
 */
export function resolveElementKey(
  tagName: string,
  attributeNames: readonly string[],
): string | null {
  if (tagName === "div") {
    if (attributeNames.includes("data-figgroup")) return "div[data-figgroup]";
    if (attributeNames.includes("data-callout")) return "div[data-callout]";
    if (attributeNames.includes("data-math")) return "div[data-math]";
    if (attributeNames.includes("data-page-break")) return "div[data-page-break]";
    return null;
  }
  if (tagName === "span") {
    if (attributeNames.includes("data-math")) return "span[data-math]";
    if (attributeNames.includes("style")) return "span[style]";
    return null;
  }
  if (tagName === "section") {
    return attributeNames.includes("data-footnotes") ? "section[data-footnotes]" : null;
  }
  if (tagName === "figure") {
    return attributeNames.includes("data-diagram") ? "figure[data-diagram]" : "figure";
  }
  if (tagName === "sup") {
    return attributeNames.includes("data-fn") ? "sup[data-fn]" : "sup";
  }
  return Object.hasOwn(ELEMENT_RULES, tagName) ? tagName : null;
}

/** 화이트리스트 키에서 실제 태그명을 얻는다. */
export function tagNameOfKey(key: string): string {
  const bracket = key.indexOf("[");
  return -1 === bracket ? key : key.slice(0, bracket);
}
