import { normalizeFragment } from "./normalize.js";
import {
  attributeValueOf,
  childElementsOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  setAttributeValue,
  type ParsedElement,
  type ParsedNode,
} from "./parse.js";

/** 본문 제목 하나(h2~h4). 접기 글·콜아웃 안의 것도 문서 순서대로 든다 */
export interface HeadingEntry {
  /** 제목 1~3(h2~h4) */
  readonly level: 1 | 2 | 3;
  readonly text: string;
  /** 제목 ID. 링크가 걸린 적이 없으면 null(설계서 4.6절) */
  readonly id: string | null;
}

const LEVEL_OF: Readonly<Record<string, 1 | 2 | 3>> = { h2: 1, h3: 2, h4: 3 };

function textOf(node: ParsedNode): string {
  return childNodesOf(node)
    .map((child) => (isTextNode(child) ? child.value : isElement(child) ? textOf(child) : ""))
    .join("");
}

function headingElementsOf(node: ParsedNode, found: ParsedElement[]): ParsedElement[] {
  for (const element of childElementsOf(node)) {
    if (LEVEL_OF[element.tagName] !== undefined) found.push(element);
    else headingElementsOf(element, found);
  }
  return found;
}

function entryOf(element: ParsedElement): HeadingEntry {
  return {
    level: LEVEL_OF[element.tagName] ?? 1,
    text: textOf(element).replace(/\s+/g, " ").trim(),
    id: attributeValueOf(element, "data-id") ?? null,
  };
}

/** 노트의 제목들. 문서 순서 */
export function headingsOf(html: string): HeadingEntry[] {
  const article = findArticle(parseDocumentFragment(html));
  return article === null ? [] : headingElementsOf(article, []).map(entryOf);
}

export type HeadingIdOutcome =
  | { readonly ok: true; readonly id: string; /** 바뀐 문서. ID 가 이미 있었으면 null */ readonly html: string | null }
  | { readonly ok: false };

/**
 * index 번째 제목(글자가 text 와 같아야 한다)에 ID 를 준다. 이미 있으면 그 ID.
 * 수정일은 그대로 둔다(글이 바뀐 것이 아니다). 저장 형식에 맞지 않는 노트면 실패
 */
export function withHeadingId(html: string, index: number, text: string, create: () => string): HeadingIdOutcome {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  const headings = article === null ? [] : headingElementsOf(article, []);
  const heading = headings[index];
  if (heading === undefined) return { ok: false };
  const entry = entryOf(heading);
  if (entry.text !== text) return { ok: false };
  if (entry.id !== null) return { ok: true, id: entry.id, html: null };
  const taken = new Set(headings.map((element) => attributeValueOf(element, "data-id")));
  let id = create();
  while (taken.has(id)) id = create();
  setAttributeValue(heading, "data-id", id);
  const normalized = normalizeFragment(fragment);
  return normalized.ok ? { ok: true, id, html: normalized.html } : { ok: false };
}
