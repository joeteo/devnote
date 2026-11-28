import { renumberFootnotes } from "./footnotes.js";
import {
  findArticle,
  parseDocumentFragment,
  setAttributeValue,
  type ParsedFragment,
} from "./parse.js";
import { serializeFragment } from "./serialize.js";
import type { NormalizeResult } from "./types.js";
import { validateFragment } from "./validate.js";

export interface NormalizeOptions {
  /** 주면 `data-updated` 를 이 값으로 바꾼다. 저장 시점을 찍는 데 쓴다. */
  readonly updatedAt?: string;
}

/**
 * 저장 직전 단일 관문.
 * 시각 기록 → 검증 → 각주 번호 재부여 → 정규 직렬화 순으로 처리하고,
 * 어느 단계든 위반이 있으면 아무것도 쓰지 않고 위반 목록을 반환한다.
 */
export function normalizeFragment(
  fragment: ParsedFragment,
  options: NormalizeOptions = {},
): NormalizeResult {
  const article = findArticle(fragment);
  if (null === article) {
    return {
      ok: false,
      violations: [
        { kind: "invalidStructure", path: "", detail: "article 요소가 없다" },
      ],
    };
  }

  // 검증 전에 찍어야 시각 형식까지 검증 대상이 된다.
  if (undefined !== options.updatedAt) {
    setAttributeValue(article, "data-updated", options.updatedAt);
  }

  const violations = validateFragment(fragment);
  if (0 < violations.length) return { ok: false, violations };

  const footnoteViolations = renumberFootnotes(article);
  if (0 < footnoteViolations.length) {
    return { ok: false, violations: footnoteViolations };
  }

  return { ok: true, html: serializeFragment(fragment) };
}

export function normalizeDocument(
  html: string,
  options: NormalizeOptions = {},
): NormalizeResult {
  return normalizeFragment(parseDocumentFragment(html), options);
}
