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

/** 같은 내용의 새 노트로 바꾼다(복제). ID·만든 시각·제목을 새로 준다. */
/** 다이어그램 ID 도 새로 준다(원본과 겹치지 않게). */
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
  setAttributeValue(article, "data-id", id);
  setAttributeValue(article, "data-created", createdAt);
  replaceChildren(heading, [createTextNode(title, heading)]);
  return normalizeFragment(fragment, { updatedAt: createdAt, diagramIds: { create: createDiagramId, renew: true } });
}
