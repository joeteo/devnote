import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  type ParsedElement,
  type ParsedNode,
} from "@shared/schema/index.js";
import { parseNoteLinkTarget } from "@shared/vault-model/index.js";
import { diagramSearchText } from "@shared/diagram/diagram-text.js";

/** 검색에 쓰는 노트의 글자. 필드마다 가중치가 다르다(설계서 6.2절). */
export interface NoteText {
  readonly id: string | null;
  readonly title: string;
  /** 문단·목록·표·인용·콜아웃·접기 글·각주·수식(LaTeX). 코드블록과 캡션은 뺀다. */
  readonly body: string;
  readonly code: string;
  /** 이미지·다이어그램 캡션과 다이어그램 글자(Mermaid 문법 낱말은 뺀다) */
  readonly captions: string;
  /** 이 노트가 가리키는 노트 ID(note:// 링크, 제목 링크 포함). 백링크에 쓴다. */
  readonly links: readonly string[];
  /** 이 노트의 제목 ID(h2~h4 의 data-id). 다른 노트의 제목 링크가 깨졌는지 본다 */
  readonly headingIds: readonly string[];
  /** 이 노트의 제목 링크 */
  readonly headingLinks: readonly HeadingLink[];
}

export interface HeadingLink {
  readonly noteId: string;
  readonly headingId: string;
  /** 링크 글자 */
  readonly text: string;
}

const HEADING_TAGS = new Set(["h2", "h3", "h4"]);

/** 이 요소가 끝나면 줄을 바꾼다. 앞뒤 블록의 글자가 붙어 없는 낱말이 생기지 않게 한다. */
const BLOCK_TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "li", "blockquote", "pre", "table", "tr", "td", "th",
  "figure", "figcaption", "div", "section", "ol", "ul", "hr", "details", "summary",
]);

interface Collected {
  title: string[];
  body: string[];
  code: string[];
  captions: string[];
  links: Set<string>;
  headingIds: string[];
  headingLinks: HeadingLink[];
}

/** 저장 형식 HTML 에서 필드별 글자와 링크를 뽑는다. 검증하지 않는다(밖에서 고친 파일도 색인한다). */
export function extractNoteText(html: string): NoteText {
  const article = findArticle(parseDocumentFragment(html));
  const collected: Collected = { title: [], body: [], code: [], captions: [], links: new Set(), headingIds: [], headingLinks: [] };
  if (article !== null) walk(article, collected, "body");
  return {
    id: article === null ? null : attributeValueOf(article, "data-id") ?? null,
    title: tidy(collected.title),
    body: tidy(collected.body),
    code: tidy(collected.code),
    captions: tidy(collected.captions),
    links: [...collected.links],
    headingIds: collected.headingIds,
    headingLinks: collected.headingLinks,
  };
}

type Field = "title" | "body" | "code" | "captions";

function walk(node: ParsedNode, collected: Collected, field: Field): void {
  for (const child of childNodesOf(node)) {
    if (isTextNode(child)) {
      collected[field].push(child.value);
      continue;
    }
    if (!isElement(child)) continue;
    // 각주 참조의 번호(¹)는 글이 아니다. 각주 내용은 문서 끝 목록에서 읽는다
    if (child.tagName === "sup" && attributeValueOf(child, "data-fn") !== undefined) continue;
    if (child.tagName === "figure" && attributeValueOf(child, "data-diagram") !== undefined) {
      collectDiagram(child, collected);
      continue;
    }
    const childField = fieldOf(child, field);
    collectAttributes(child, collected, childField);
    walk(child, collected, childField);
    if (BLOCK_TAGS.has(child.tagName)) collected[childField].push("\n");
  }
}

/** 다이어그램: 코드에서 사람이 쓴 글자와 캡션을 캡션 필드에 넣는다 */
function collectDiagram(figure: ParsedElement, collected: Collected): void {
  for (const child of childNodesOf(figure)) {
    if (!isElement(child)) continue;
    if (child.tagName === "pre") collected.captions.push(diagramSearchText(textOf(child)), "\n");
    else if (child.tagName === "figcaption") {
      walk(child, collected, "captions");
      collected.captions.push("\n");
    }
  }
}

function textOf(node: ParsedNode): string {
  return childNodesOf(node)
    .map((child) => (isTextNode(child) ? child.value : isElement(child) ? textOf(child) : ""))
    .join("");
}

function fieldOf(element: ParsedElement, parent: Field): Field {
  if (element.tagName === "h1") return "title";
  if (element.tagName === "pre") return "code";
  if (element.tagName === "figcaption") return "captions";
  return parent;
}

/** 글자로 보이지 않지만 찾아야 하는 값: 수식 LaTeX, 각주 내용, 노트 링크. */
function collectAttributes(element: ParsedElement, collected: Collected, field: Field): void {
  const latex = attributeValueOf(element, "data-math");
  if (latex !== undefined) collected[field].push(` ${latex} `);
  const headingId = HEADING_TAGS.has(element.tagName) ? attributeValueOf(element, "data-id") : undefined;
  if (headingId !== undefined) collected.headingIds.push(headingId);
  const href = element.tagName === "a" ? attributeValueOf(element, "href") : undefined;
  const target = href === undefined ? null : parseNoteLinkTarget(href);
  if (target === null) return;
  collected.links.add(target.noteId);
  if (target.headingId !== null) {
    collected.headingLinks.push({ noteId: target.noteId, headingId: target.headingId, text: textOf(element).replace(/\s+/g, " ").trim() });
  }
}

/** 줄마다 앞뒤 공백을 걷고 빈 줄을 뺀다. */
function tidy(parts: readonly string[]): string {
  return parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .join("\n");
}
