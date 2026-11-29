import { renumberFootnotes } from "./footnotes.js";
import {
  attributeValueOf,
  childElementsOf,
  findArticle,
  parseDocumentFragment,
  setAttributeValue,
  type ParsedElement,
  type ParsedFragment,
  type ParsedNode,
} from "./parse.js";
import { serializeFragment } from "./serialize.js";
import type { NormalizeResult } from "./types.js";
import { validateFragment } from "./validate.js";

export interface NormalizeOptions {
  /** 주면 `data-updated` 를 이 값으로 바꾼다. 저장 시점을 찍는 데 쓴다. */
  readonly updatedAt?: string;
  /** 주면 figure 안 img 의 src 를 data-img 로 다시 계산한다. 노트 위치에 맞는 상대 경로를 준다. */
  readonly imageSource?: (imageId: string) => string;
}

/** figure[data-img] 의 img src 를 다시 쓴다. src 는 data-img 에서 나오는 값이다. */
function retargetImageSources(node: ParsedNode, imageSource: (imageId: string) => string): void {
  for (const element of childElementsOf(node)) {
    const imageId = element.tagName === "figure" ? attributeValueOf(element, "data-img") : undefined;
    if (imageId === undefined) {
      retargetImageSources(element, imageSource);
      continue;
    }
    const image = childElementsOf(element).find((child: ParsedElement) => child.tagName === "img");
    if (image !== undefined) setAttributeValue(image, "src", imageSource(imageId));
  }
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

  if (undefined !== options.imageSource) retargetImageSources(article, options.imageSource);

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
