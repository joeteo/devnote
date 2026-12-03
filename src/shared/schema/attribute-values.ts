import { parseStyleAttribute } from "./style.js";
import type { ViolationKind } from "./types.js";
import {
  BLOCK_ALIGNMENTS,
  CALLOUT_KINDS,
  CELL_VERTICAL_ALIGNMENTS,
  DIAGRAM_ENGINES,
  DIAGRAM_ID_PATTERN,
  CODE_LANGUAGE_PATTERN,
  FIGURE_GROUP_SIZES,
  FIGURE_WIDTH_MAX,
  FIGURE_WIDTH_MIN,
  HIGHLIGHT_COLORS,
  IMAGE_ID_PATTERN,
  NOTE_ID_PATTERN,
} from "./whitelist.js";

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d{0,4}$/;
const CELL_SPAN_PATTERN = /^[1-9]\d?$/;
const COLUMN_PERCENTS_PATTERN = /^(?:100|[1-9]\d?)(?:,(?:100|[1-9]\d?))*$/;
const FOOTNOTE_NUMBER_PATTERN = /^[1-9]\d{0,2}$/;
const FOOTNOTE_ID_PATTERN = /^fn-[1-9]\d{0,2}$/;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;
const MAX_MATH_LENGTH = 2000;

export interface AttributeProblem {
  readonly kind: ViolationKind;
  readonly detail: string;
}

function invalid(detail: string): AttributeProblem {
  return { kind: "invalidAttributeValue", detail };
}

function oneOf(value: string, allowed: readonly string[]): AttributeProblem | null {
  return allowed.includes(value)
    ? null
    : invalid(`허용되지 않은 값 "${value}". 가능한 값: ${allowed.join(", ")}`);
}

function matching(
  value: string,
  pattern: RegExp,
  description: string,
): AttributeProblem | null {
  return pattern.test(value)
    ? null
    : invalid(`${description} 형식이 아니다: "${value}"`);
}

function validateLinkHref(value: string): AttributeProblem | null {
  if (value.startsWith("note://")) {
    return matching(value.slice("note://".length), NOTE_ID_PATTERN, "note 링크의 노트 ID");
  }
  if (value.startsWith("https://") || value.startsWith("http://")) return null;
  if (value.startsWith("mailto:")) return null;
  return invalid(
    `허용되지 않은 링크 형식 "${value}". note:// · https:// · http:// · mailto: 만 가능`,
  );
}

/** 저장 시점의 이미지 경로는 Vault 내부 상대 경로여야 한다. */
function validateImageSource(value: string): AttributeProblem | null {
  if (value === "") return invalid("src 가 비어 있다");
  if (URL_SCHEME_PATTERN.test(value)) {
    return invalid(`저장된 문서의 src 는 상대 경로여야 한다: "${value}"`);
  }
  if (value.startsWith("/")) return invalid(`절대 경로를 쓸 수 없다: "${value}"`);
  return null;
}

function validateMathSource(value: string): AttributeProblem | null {
  if (value.trim() === "") return invalid("수식이 비어 있다");
  if (MAX_MATH_LENGTH < value.length) {
    return invalid(`수식이 너무 길다 (${value.length} > ${MAX_MATH_LENGTH})`);
  }
  return null;
}

function validateStyle(value: string): AttributeProblem | null {
  const parsed = parseStyleAttribute(value);
  if (parsed.disallowedProperties.length > 0) {
    return {
      kind: "disallowedStyleProperty",
      detail: `허용되지 않은 스타일 속성: ${parsed.disallowedProperties.join(", ")}`,
    };
  }
  if (parsed.invalidValues.length > 0) {
    return invalid(`잘못된 스타일 값: ${parsed.invalidValues.join(", ")}`);
  }
  if (parsed.declarations.size === 0) return invalid("스타일 선언이 비어 있다");
  return null;
}

type Validator = (value: string) => AttributeProblem | null;

/** 이미지·다이어그램 표시 폭 */
function validateFigureWidth(value: string): AttributeProblem | null {
  const width = Number(value);
  return /^\d+$/.test(value) && width >= FIGURE_WIDTH_MIN && width <= FIGURE_WIDTH_MAX
    ? null
    : invalid(`${FIGURE_WIDTH_MIN}~${FIGURE_WIDTH_MAX} 사이 정수(본문 폭 대비 %)가 아니다: "${value}"`);
}

function tableCellValidators(tag: "th" | "td"): Record<string, Validator> {
  return {
    [`${tag}.colspan`]: (value) => matching(value, CELL_SPAN_PATTERN, "1~99 정수"),
    [`${tag}.rowspan`]: (value) => matching(value, CELL_SPAN_PATTERN, "1~99 정수"),
    [`${tag}.data-align`]: (value) => oneOf(value, BLOCK_ALIGNMENTS),
    [`${tag}.data-valign`]: (value) => oneOf(value, CELL_VERTICAL_ALIGNMENTS),
    [`${tag}.data-bg`]: (value) => oneOf(value, HIGHLIGHT_COLORS),
    [`${tag}.data-width`]: (value) => matching(value, COLUMN_PERCENTS_PATTERN, "쉼표로 나눈 1~100 정수(%)"),
  };
}

/** "<키>.<속성>" → 검증기 */
const VALIDATORS: Readonly<Record<string, Validator>> = {
  "article.data-id": (value) => matching(value, NOTE_ID_PATTERN, "노트 ID"),
  "article.data-created": (value) => matching(value, TIMESTAMP_PATTERN, "ISO 8601 시각"),
  "article.data-updated": (value) => matching(value, TIMESTAMP_PATTERN, "ISO 8601 시각"),

  "figure[data-diagram].data-diagram": (value) => oneOf(value, DIAGRAM_ENGINES),
  "figure[data-diagram].data-id": (value) => matching(value, DIAGRAM_ID_PATTERN, "다이어그램 ID"),
  "figure[data-diagram].data-width": validateFigureWidth,
  "figure.data-img": (value) => matching(value, IMAGE_ID_PATTERN, "이미지 ID"),
  "figure.data-width": validateFigureWidth,
  "img.src": validateImageSource,
  "img.width": (value) => matching(value, POSITIVE_INTEGER_PATTERN, "양의 정수"),
  "img.height": (value) => matching(value, POSITIVE_INTEGER_PATTERN, "양의 정수"),

  "code.data-lang": (value) => matching(value, CODE_LANGUAGE_PATTERN, "언어 식별자"),
  "li.data-checked": (value) => oneOf(value, ["true", "false"]),

  "h2.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "h3.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "h4.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "p.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),

  ...tableCellValidators("th"),
  ...tableCellValidators("td"),

  "div[data-figgroup].data-figgroup": (value) => oneOf(value, FIGURE_GROUP_SIZES),
  "div[data-callout].data-callout": (value) => oneOf(value, CALLOUT_KINDS),
  "div[data-math].data-math": validateMathSource,
  "span[data-math].data-math": validateMathSource,
  "section[data-footnotes].data-footnotes": () => null,

  "a.href": validateLinkHref,
  "mark.data-color": (value) => oneOf(value, HIGHLIGHT_COLORS),
  "span[style].style": validateStyle,
  "sup[data-fn].data-fn": (value) =>
    matching(value, FOOTNOTE_NUMBER_PATTERN, "각주 번호"),
};

const FOOTNOTE_VALIDATORS: Readonly<Record<string, Validator>> = {
  "li.id": (value) => matching(value, FOOTNOTE_ID_PATTERN, "각주 항목 ID (fn-N)"),
};

export function validateAttributeValue(
  elementKey: string,
  attributeName: string,
  value: string,
  inFootnotes: boolean,
): AttributeProblem | null {
  const lookup = `${elementKey}.${attributeName}`;
  const validator = inFootnotes
    ? FOOTNOTE_VALIDATORS[lookup] ?? VALIDATORS[lookup]
    : VALIDATORS[lookup];
  return validator === undefined ? null : validator(value);
}

export { FOOTNOTE_ID_PATTERN, FOOTNOTE_NUMBER_PATTERN };
