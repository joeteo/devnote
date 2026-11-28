import { renumberFootnotes } from "./footnotes.js";
import { findArticle, parseDocumentFragment } from "./parse.js";
import { serializeFragment } from "./serialize.js";
import type { NormalizeResult } from "./types.js";
import { validateFragment } from "./validate.js";

/**
 * 저장 직전 단일 관문.
 * 검증 → 각주 번호 재부여 → 정규 직렬화 순으로 처리하고,
 * 어느 단계든 위반이 있으면 아무것도 쓰지 않고 위반 목록을 반환한다.
 */
export function normalizeDocument(html: string): NormalizeResult {
  const fragment = parseDocumentFragment(html);

  const violations = validateFragment(fragment);
  if (0 < violations.length) return { ok: false, violations };

  const article = findArticle(fragment);
  if (null === article) {
    return {
      ok: false,
      violations: [
        { kind: "invalidStructure", path: "", detail: "article 요소가 없다" },
      ],
    };
  }

  const footnoteViolations = renumberFootnotes(article);
  if (0 < footnoteViolations.length) {
    return { ok: false, violations: footnoteViolations };
  }

  return { ok: true, html: serializeFragment(fragment) };
}
