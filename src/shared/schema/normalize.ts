import { diagramEngineOf } from "../diagram/diagram-engine.js";
import { isValidFileLink } from "../vault-model/file-link.js";
import { renumberFootnotes } from "./footnotes.js";
import {
  attributeValueOf,
  childElementsOf,
  childNodesOf,
  findArticle,
  isTextNode,
  parseDocumentFragment,
  removeAttribute,
  setAttributeValue,
  type ParsedElement,
  type ParsedFragment,
  type ParsedNode,
} from "./parse.js";
import { schemaText } from "./messages/index.js";
import { serializeFragment } from "./serialize.js";
import type { NormalizeResult } from "./types.js";
import { validateFragment } from "./validate.js";

export interface NormalizeOptions {
  /** 주면 `data-updated` 를 이 값으로 바꾼다. 저장 시점을 찍는 데 쓴다. */
  readonly updatedAt?: string;
  /** 주면 figure 안 img 의 src 를 data-img 로 다시 계산한다. 노트 위치에 맞는 상대 경로를 준다. */
  readonly imageSource?: (imageId: string) => string;
  /** 주면 파일 링크(a[data-file])의 href 를 data-file 로 다시 계산한다. 노트 위치에 맞는 값을 준다. */
  readonly fileHref?: (dataFile: string) => string;
  /**
   * 주면 ID 가 없거나 앞의 것과 겹치는 다이어그램에 새 ID 를 준다. 예전 노트·AI 가 쓴 노트·복사해 붙인 다이어그램이 여기서 ID 를 받는다.
   * renew 면 모두 새로 준다(노트 복제).
   */
  readonly diagramIds?: { readonly create: () => string; readonly renew?: boolean };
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

/** a[data-file] 의 href 를 다시 쓴다. href 는 data-file 에서 나오는 값이다. 틀린 data-file 은 검증이 잡는다 */
function retargetFileLinks(node: ParsedNode, fileHref: (dataFile: string) => string): void {
  for (const element of childElementsOf(node)) {
    const dataFile = element.tagName === "a" ? attributeValueOf(element, "data-file") : undefined;
    if (dataFile !== undefined && isValidFileLink(dataFile)) setAttributeValue(element, "href", fileHref(dataFile));
    retargetFileLinks(element, fileHref);
  }
}

/** 다이어그램마다 ID 하나. 겹치면 뒤의 것을 새로 준다. */
function assignDiagramIds(node: ParsedNode, ids: NonNullable<NormalizeOptions["diagramIds"]>, seen: Set<string>): void {
  for (const element of childElementsOf(node)) {
    if (element.tagName !== "figure" || attributeValueOf(element, "data-diagram") === undefined) {
      assignDiagramIds(element, ids, seen);
      continue;
    }
    let id = attributeValueOf(element, "data-id");
    if (ids.renew === true || id === undefined || seen.has(id)) {
      id = ids.create();
      setAttributeValue(element, "data-id", id);
    }
    seen.add(id);
  }
}

/** 다이어그램의 엔진 표시(data-diagram·code 의 data-lang)는 코드가 정한다(설계서 4.4절). 엔진 밖 값은 검증이 잡도록 둔다 */
function markDiagramEngines(node: ParsedNode): void {
  for (const element of childElementsOf(node)) {
    const engine = attributeValueOf(element, "data-diagram");
    if (element.tagName !== "figure" || engine === undefined) {
      markDiagramEngines(element);
      continue;
    }
    if (engine !== "mermaid" && engine !== "wavedrom") continue;
    const pre = childElementsOf(element).find((child) => child.tagName === "pre");
    const code = pre === undefined ? undefined : childElementsOf(pre).find((child) => child.tagName === "code");
    if (code === undefined) continue;
    const source = childNodesOf(code)
      .map((child) => (isTextNode(child) ? child.value : ""))
      .join("");
    const actual = diagramEngineOf(source);
    setAttributeValue(element, "data-diagram", actual);
    setAttributeValue(code, "data-lang", actual);
  }
}

const HEADING_TAGS = new Set(["h2", "h3", "h4"]);

/** 제목 ID 는 노트 안에서 하나씩. 겹치면 뒤의 것을 지운다(복사해 붙인 제목, 설계서 4.6절). */
function dropDuplicateHeadingIds(node: ParsedNode, seen: Set<string>): void {
  for (const element of childElementsOf(node)) {
    const id = HEADING_TAGS.has(element.tagName) ? attributeValueOf(element, "data-id") : undefined;
    if (id === undefined) {
      dropDuplicateHeadingIds(element, seen);
      continue;
    }
    if (seen.has(id)) removeAttribute(element, "data-id");
    else seen.add(id);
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
  if (article === null) {
    return {
      ok: false,
      violations: [
        { kind: "invalidStructure", path: "", detail: schemaText().missingArticle },
      ],
    };
  }

  // 검증 전에 찍어야 시각 형식까지 검증 대상이 된다.
  if (options.updatedAt !== undefined) {
    setAttributeValue(article, "data-updated", options.updatedAt);
  }

  if (options.imageSource !== undefined) retargetImageSources(article, options.imageSource);
  if (options.fileHref !== undefined) retargetFileLinks(article, options.fileHref);
  if (options.diagramIds !== undefined) assignDiagramIds(article, options.diagramIds, new Set());
  markDiagramEngines(article);
  dropDuplicateHeadingIds(article, new Set());

  const violations = validateFragment(fragment);
  if (violations.length > 0) return { ok: false, violations };

  const footnoteViolations = renumberFootnotes(article);
  if (footnoteViolations.length > 0) {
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
