import { BUTTON_VALUES } from "../render/link-button.js";
import { parseCellCondition } from "../table-formula/cell-condition.js";
import { MAX_DECIMALS, MAX_HEX_DIGITS, parseCellNumber } from "../table-formula/number-format.js";
import { isFileLinkHref, isValidFileLink } from "../vault-model/file-link.js";
import { schemaText } from "./messages/index.js";
import { parseStyleAttribute } from "./style.js";
import type { ViolationKind } from "./types.js";
import {
  BLOCK_ALIGNMENTS,
  CALLOUT_KINDS,
  CELL_NUMBER_FLAGS,
  CELL_SORT_DIRECTIONS,
  CELL_VERTICAL_ALIGNMENTS,
  DIAGRAM_ENGINES,
  DIAGRAM_ID_PATTERN,
  HEADING_ID_PATTERN,
  CODE_LANGUAGE_PATTERN,
  FIGURE_GROUP_SIZES,
  FIGURE_WIDTH_MAX,
  FIGURE_WIDTH_MIN,
  HIGHLIGHT_COLORS,
  IMAGE_ID_PATTERN,
  NOTE_ID_PATTERN,
  PAGE_ORIENTATIONS,
  PAGE_VIEWS,
  AI_VISIBILITIES,
} from "./whitelist.js";

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d{0,4}$/;
const CELL_SPAN_PATTERN = /^[1-9]\d?$/;
const COLUMN_PERCENTS_PATTERN = /^(?:100|[1-9]\d?)(?:,(?:100|[1-9]\d?))*$/;
const FOOTNOTE_NUMBER_PATTERN = /^[1-9]\d{0,2}$/;
/** = 로 시작하는 한 줄 */
const CELL_FORMULA_PATTERN = /^=[^\n\r]{1,2000}$/;
const CELL_DIGITS_PATTERN = new RegExp(`^(?:${Array.from({ length: MAX_HEX_DIGITS }, (_, index) => index + 1).join("|")})$`);
const CELL_DECIMALS_PATTERN = new RegExp(`^(?:${Array.from({ length: MAX_DECIMALS + 1 }, (_, index) => index).join("|")})$`);
const FOOTNOTE_ID_PATTERN = /^fn-[1-9]\d{0,2}$/;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;
const NOTE_LINK_TARGET_PATTERN = new RegExp(`^${NOTE_ID_PATTERN.source.slice(1, -1)}(?:#${HEADING_ID_PATTERN.source.slice(1, -1)})?$`);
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
    : invalid(schemaText().valueNotAllowed(value, allowed.join(", ")));
}

function matching(
  value: string,
  pattern: RegExp,
  description: string,
): AttributeProblem | null {
  return pattern.test(value)
    ? null
    : invalid(schemaText().formatMismatch(description, value));
}

function validateLinkHref(value: string): AttributeProblem | null {
  if (value.startsWith("note://")) {
    return matching(value.slice("note://".length), NOTE_LINK_TARGET_PATTERN, schemaText().noteLinkIdFormat);
  }
  if (value.startsWith("https://") || value.startsWith("http://")) return null;
  if (value.startsWith("mailto:")) return null;
  // 파일 링크의 href. data-file 이 함께 있어야 한다(validateAnchor)
  if (isFileLinkHref(value)) return null;
  return invalid(schemaText().linkNotAllowed(value));
}

/** a 의 href 와 data-file 짝. 파일 주소 꼴의 href 는 data-file 이 있을 때만 받는다. */
export function validateAnchor(href: string | undefined, dataFile: string | undefined): AttributeProblem | null {
  if (dataFile !== undefined || href === undefined || !isFileLinkHref(href)) return null;
  return invalid(schemaText().linkNotAllowed(href));
}

/** 저장 시점의 이미지 경로는 Vault 내부 상대 경로여야 한다. */
function validateImageSource(value: string): AttributeProblem | null {
  if (value === "") return invalid(schemaText().imageSourceEmpty);
  if (URL_SCHEME_PATTERN.test(value)) {
    return invalid(schemaText().imageSourceNotRelative(value));
  }
  if (value.startsWith("/")) return invalid(schemaText().imageSourceAbsolute(value));
  return null;
}

function validateMathSource(value: string): AttributeProblem | null {
  if (value.trim() === "") return invalid(schemaText().mathEmpty);
  if (value.length > MAX_MATH_LENGTH) {
    return invalid(schemaText().mathTooLong(value.length, MAX_MATH_LENGTH));
  }
  return null;
}

function validateStyle(value: string): AttributeProblem | null {
  const parsed = parseStyleAttribute(value);
  if (parsed.disallowedProperties.length > 0) {
    return {
      kind: "disallowedStyleProperty",
      detail: schemaText().styleNotAllowed(parsed.disallowedProperties.join(", ")),
    };
  }
  if (parsed.invalidValues.length > 0) {
    return invalid(schemaText().styleInvalid(parsed.invalidValues.join(", ")));
  }
  if (parsed.declarations.size === 0) return invalid(schemaText().styleEmpty);
  return null;
}

type Validator = (value: string) => AttributeProblem | null;

/** 이미지·다이어그램 표시 폭 */
function validateFigureWidth(value: string): AttributeProblem | null {
  const width = Number(value);
  return /^\d+$/.test(value) && width >= FIGURE_WIDTH_MIN && width <= FIGURE_WIDTH_MAX
    ? null
    : invalid(schemaText().figureWidthInvalid(FIGURE_WIDTH_MIN, FIGURE_WIDTH_MAX, value));
}

function tableCellValidators(tag: "th" | "td"): Record<string, Validator> {
  return {
    [`${tag}.colspan`]: (value) => matching(value, CELL_SPAN_PATTERN, schemaText().cellSpanFormat),
    [`${tag}.rowspan`]: (value) => matching(value, CELL_SPAN_PATTERN, schemaText().cellSpanFormat),
    [`${tag}.data-align`]: (value) => oneOf(value, BLOCK_ALIGNMENTS),
    [`${tag}.data-valign`]: (value) => oneOf(value, CELL_VERTICAL_ALIGNMENTS),
    [`${tag}.data-bg`]: (value) => oneOf(value, HIGHLIGHT_COLORS),
    [`${tag}.data-width`]: (value) => matching(value, COLUMN_PERCENTS_PATTERN, schemaText().columnWidthsFormat),
    [`${tag}.data-formula`]: (value) => matching(value, CELL_FORMULA_PATTERN, schemaText().cellFormulaFormat),
    [`${tag}.data-value`]: (value) => (parseCellNumber(value) === null ? invalid(schemaText().cellNumberFormat(value)) : null),
    [`${tag}.data-comma`]: (value) => oneOf(value, CELL_NUMBER_FLAGS),
    [`${tag}.data-hex`]: (value) => oneOf(value, CELL_NUMBER_FLAGS),
    [`${tag}.data-sort`]: (value) => oneOf(value, CELL_SORT_DIRECTIONS),
    [`${tag}.data-decimals`]: (value) => matching(value, CELL_DECIMALS_PATTERN, schemaText().cellDecimalsFormat(MAX_DECIMALS)),
    [`${tag}.data-digits`]: (value) => matching(value, CELL_DIGITS_PATTERN, schemaText().cellDigitsFormat(MAX_HEX_DIGITS)),
    [`${tag}.data-when`]: (value) => (parseCellCondition(value) === null ? invalid(schemaText().cellConditionFormat(value)) : null),
    [`${tag}.data-when-bg`]: (value) => oneOf(value, HIGHLIGHT_COLORS),
    [`${tag}.data-when-hit`]: (value) => oneOf(value, CELL_NUMBER_FLAGS),
  };
}

/** "<키>.<속성>" → 검증기 */
const VALIDATORS: Readonly<Record<string, Validator>> = {
  "article.data-id": (value) => matching(value, NOTE_ID_PATTERN, schemaText().noteIdFormat),
  "article.data-created": (value) => matching(value, TIMESTAMP_PATTERN, schemaText().timestampFormat),
  "article.data-updated": (value) => matching(value, TIMESTAMP_PATTERN, schemaText().timestampFormat),
  "article.data-page": (value) => oneOf(value, PAGE_ORIENTATIONS),
  "article.data-page-view": (value) => oneOf(value, PAGE_VIEWS),
  "article.data-ai": (value) => oneOf(value, AI_VISIBILITIES),

  "figure[data-diagram].data-diagram": (value) => oneOf(value, DIAGRAM_ENGINES),
  "h2.data-id": (value) => matching(value, HEADING_ID_PATTERN, schemaText().headingIdFormat),
  "h3.data-id": (value) => matching(value, HEADING_ID_PATTERN, schemaText().headingIdFormat),
  "h4.data-id": (value) => matching(value, HEADING_ID_PATTERN, schemaText().headingIdFormat),
  "figure[data-diagram].data-id": (value) => matching(value, DIAGRAM_ID_PATTERN, schemaText().diagramIdFormat),
  "figure[data-diagram].data-width": validateFigureWidth,
  "figure.data-img": (value) => matching(value, IMAGE_ID_PATTERN, schemaText().imageIdFormat),
  "figure.data-width": validateFigureWidth,
  "img.src": validateImageSource,
  "img.width": (value) => matching(value, POSITIVE_INTEGER_PATTERN, schemaText().positiveIntegerFormat),
  "img.height": (value) => matching(value, POSITIVE_INTEGER_PATTERN, schemaText().positiveIntegerFormat),

  "code.data-lang": (value) => matching(value, CODE_LANGUAGE_PATTERN, schemaText().languageFormat),
  "li.data-checked": (value) => oneOf(value, ["true", "false"]),
  "ol.start": (value) => matching(value, POSITIVE_INTEGER_PATTERN, schemaText().positiveIntegerFormat),

  "h2.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "h3.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "h4.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),
  "p.data-align": (value) => oneOf(value, BLOCK_ALIGNMENTS),

  ...tableCellValidators("th"),
  ...tableCellValidators("td"),

  "div[data-figgroup].data-figgroup": (value) => oneOf(value, FIGURE_GROUP_SIZES),
  "div[data-callout].data-callout": (value) => oneOf(value, CALLOUT_KINDS),
  "div[data-math].data-math": validateMathSource,
  "div[data-page-break].data-page-break": (value) => oneOf(value, [""]),
  "span[data-math].data-math": validateMathSource,
  "section[data-footnotes].data-footnotes": () => null,

  "a.href": validateLinkHref,
  "pre.data-line-numbers": (value) => oneOf(value, [""]),
  "a.data-button": (value) => oneOf(value, BUTTON_VALUES),
  "a.data-file": (value) => (isValidFileLink(value) ? null : invalid(schemaText().fileLinkFormat(value))),
  "mark.data-color": (value) => oneOf(value, HIGHLIGHT_COLORS),
  "hr.data-color": (value) => oneOf(value, HIGHLIGHT_COLORS),
  "span[style].style": validateStyle,
  "sup[data-fn].data-fn": (value) =>
    matching(value, FOOTNOTE_NUMBER_PATTERN, schemaText().footnoteNumberFormat),
};

const FOOTNOTE_VALIDATORS: Readonly<Record<string, Validator>> = {
  "li.id": (value) => matching(value, FOOTNOTE_ID_PATTERN, schemaText().footnoteItemIdFormat),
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
