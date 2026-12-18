import { normalizeDocument, normalizeFragment } from "./normalize.js";
import {
  attributeValueOf,
  childElementsOf,
  childNodesOf,
  createTextNode,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  removeAttribute,
  replaceChildren,
  setAttributeValue,
  type ParsedElement,
} from "./parse.js";
import { schemaText } from "./messages/index.js";
import type { NormalizeResult } from "./types.js";

export interface DocumentMeta {
  readonly id: string;
  readonly title: string;
  readonly created: string | null;
  readonly updated: string | null;
  /** 페이지 방향. data-page 가 없으면 세로 */
  readonly page: PageOrientation;
  /** 페이지 구분 표시를 켠 노트인가(data-page-view="on") */
  readonly pageView: boolean;
  /** AI 에게 숨긴 노트인가. 위 폴더 때문에 숨은 것은 모른다 */
  readonly aiHidden: boolean;
}

export type PageOrientation = "portrait" | "landscape";

function textContentOf(element: ParsedElement): string {
  return childNodesOf(element)
    .map((child) => {
      if (isTextNode(child)) return child.value;
      return isElement(child) ? textContentOf(child) : "";
    })
    .join("");
}

function headingOf(article: ParsedElement): ParsedElement | null {
  return childElementsOf(article).find((element) => element.tagName === "h1") ?? null;
}

/**
 * 검증 없이 메타만 꺼낸다.
 * 트리 표시처럼 본문이 필요 없는 곳에서 쓴다.
 */
export function readDocumentMeta(html: string): DocumentMeta | null {
  const article = findArticle(parseDocumentFragment(html));
  if (article === null) return null;

  const id = attributeValueOf(article, "data-id");
  if (id === undefined) return null;

  const heading = headingOf(article);
  return {
    id,
    title: heading === null ? "" : textContentOf(heading).trim(),
    created: attributeValueOf(article, "data-created") ?? null,
    updated: attributeValueOf(article, "data-updated") ?? null,
    page: attributeValueOf(article, "data-page") === "landscape" ? "landscape" : "portrait",
    pageView: attributeValueOf(article, "data-page-view") === "on",
    aiHidden: attributeValueOf(article, "data-ai") === "hidden",
  };
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttributeValue(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

/** 빈 노트 하나를 정규 형태로 만든다. */
export function createEmptyDocument(
  id: string,
  title: string,
  timestamp: string,
): NormalizeResult {
  const raw =
    `<article data-id="${escapeAttributeValue(id)}"` +
    ` data-created="${escapeAttributeValue(timestamp)}"` +
    ` data-updated="${escapeAttributeValue(timestamp)}">` +
    `<h1>${escapeText(title)}</h1><p></p></article>`;
  return normalizeDocument(raw);
}

/** 본문의 h1 만 바꾼다. 노트 이름 변경에 쓴다. */
export function withTitle(
  html: string,
  title: string,
  updatedAt?: string,
): NormalizeResult {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  if (article === null) {
    return {
      ok: false,
      violations: [{ kind: "invalidStructure", path: "", detail: schemaText().missingArticle }],
    };
  }

  const heading = headingOf(article);
  if (heading === null) {
    return {
      ok: false,
      violations: [{ kind: "invalidStructure", path: "article", detail: schemaText().missingTitleHeading }],
    };
  }

  replaceChildren(heading, [createTextNode(title, heading)]);
  return normalizeFragment(fragment, updatedAt === undefined ? {} : { updatedAt });
}

/** AI 에게 숨김만 바꾼다. 지난 버전으로 되돌릴 때 지금의 숨김을 지킨다 */
export function withAiHidden(html: string, hidden: boolean): NormalizeResult {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  if (article === null) {
    return { ok: false, violations: [{ kind: "invalidStructure", path: "", detail: schemaText().missingArticle }] };
  }
  if (hidden) setAttributeValue(article, "data-ai", "hidden");
  else removeAttribute(article, "data-ai");
  return normalizeFragment(fragment);
}

/** 같은 내용의 새 노트로 바꾼다(복제). ID·만든 시각·제목을 새로 준다. */
/** 다이어그램 ID 도 새로 준다(원본과 겹치지 않게). */
/** 원본 노트의 제목을 가리키던 링크를 사본의 제목으로(설계서 4.6절). 노트만 가리키는 링크는 원본 그대로 둔다 */
function retargetSelfLinks(node: ParsedElement, sourceId: string, copyId: string): void {
  const prefix = `note://${sourceId}#`;
  for (const element of childElementsOf(node)) {
    const href = element.tagName === "a" ? attributeValueOf(element, "href") : undefined;
    if (href?.startsWith(prefix) === true) setAttributeValue(element, "href", `note://${copyId}#${href.slice(prefix.length)}`);
    retargetSelfLinks(element, sourceId, copyId);
  }
}

export function asNewDocument(html: string, id: string, title: string, createdAt: string, createDiagramId: () => string): NormalizeResult {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  if (article === null) {
    return { ok: false, violations: [{ kind: "invalidStructure", path: "", detail: schemaText().missingArticle }] };
  }
  const heading = headingOf(article);
  if (heading === null) {
    return { ok: false, violations: [{ kind: "invalidStructure", path: "article", detail: schemaText().missingTitleHeading }] };
  }
  const sourceId = attributeValueOf(article, "data-id");
  if (sourceId !== undefined) retargetSelfLinks(article, sourceId, id);
  setAttributeValue(article, "data-id", id);
  setAttributeValue(article, "data-created", createdAt);
  replaceChildren(heading, [createTextNode(title, heading)]);
  return normalizeFragment(fragment, { updatedAt: createdAt, diagramIds: { create: createDiagramId, renew: true } });
}
