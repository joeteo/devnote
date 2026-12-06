import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  serializeFragment,
  type ParsedElement,
  type ParsedNode,
} from "@shared/schema/index.js";
import { createTextNode, replaceChildren } from "@shared/schema/parse.js";
import { ToolError } from "./protocol.js";

/**
 * 저장 파일(정규 HTML)을 AI 가 다루는 조각으로 나누고 되붙인다.
 * 파일은 "머리(헤더·article 여는 태그·h1 제목)" + "본문" + "꼬리(</article>)" 다. AI 는 본문만 읽고 쓴다.
 */

export interface NoteParts {
  readonly head: string;
  readonly body: string;
  readonly tail: string;
}

export function splitNote(html: string): NoteParts {
  const titleEnd = html.indexOf("</h1>");
  const articleEnd = html.lastIndexOf("</article>");
  if (titleEnd < 0 || articleEnd < titleEnd) throw new ToolError("Can't read the note file format (no article or h1).");
  const bodyStart = titleEnd + "</h1>".length;
  return { head: html.slice(0, bodyStart), body: html.slice(bodyStart, articleEnd).replace(/^\n/, "").replace(/\s+$/, ""), tail: html.slice(articleEnd) };
}

export function joinNote(parts: NoteParts, body: string): string {
  return `${parts.head}\n${body}\n${parts.tail}`;
}

export function textOf(node: ParsedNode): string {
  return childNodesOf(node)
    .map((child) => (isTextNode(child) ? child.value : isElement(child) ? textOf(child) : ""))
    .join("");
}

function childElements(node: ParsedNode): readonly ParsedElement[] {
  return childNodesOf(node).filter(isElement);
}

function walk(node: ParsedNode, visit: (element: ParsedElement) => boolean): void {
  for (const element of childElements(node)) if (visit(element)) walk(element, visit);
}

function articleOf(html: string): ParsedElement {
  const article = findArticle(parseDocumentFragment(html));
  if (article === null) throw new ToolError("Can't read the note file format (no article).");
  return article;
}

export interface DiagramPart {
  readonly id: string | null;
  /** 노트 안 순서(1부터) */
  readonly order: number;
  readonly code: string;
  readonly caption: string;
}

function diagramOf(figure: ParsedElement, order: number): DiagramPart {
  const pre = childElements(figure).find((child) => child.tagName === "pre");
  const caption = childElements(figure).find((child) => child.tagName === "figcaption");
  return { id: attributeValueOf(figure, "data-id") ?? null, order, code: pre === undefined ? "" : textOf(pre), caption: caption === undefined ? "" : textOf(caption).trim() };
}

const isDiagram = (element: ParsedElement): boolean => element.tagName === "figure" && attributeValueOf(element, "data-diagram") !== undefined;

export function diagramsOf(html: string): readonly DiagramPart[] {
  const found: DiagramPart[] = [];
  walk(articleOf(html), (element) => {
    if (!isDiagram(element)) return true;
    found.push(diagramOf(element, found.length + 1));
    return false;
  });
  return found;
}

export interface ImagePart {
  readonly id: string;
  readonly caption: string;
  readonly width: number | null;
  readonly height: number | null;
}

export function imagesOf(html: string): readonly ImagePart[] {
  const found: ImagePart[] = [];
  walk(articleOf(html), (element) => {
    const id = element.tagName === "figure" ? attributeValueOf(element, "data-img") : undefined;
    if (id === undefined) return true;
    const image = childElements(element).find((child) => child.tagName === "img");
    const caption = childElements(element).find((child) => child.tagName === "figcaption");
    const size = (name: string): number | null => {
      const value = image === undefined ? undefined : attributeValueOf(image, name);
      return value === undefined ? null : Number(value);
    };
    found.push({ id, caption: caption === undefined ? "" : textOf(caption).trim(), width: size("width"), height: size("height") });
    return false;
  });
  return found;
}

/** 그 ID 의 다이어그램 코드를 바꾼 파일 전체. 없으면 null */
export function withDiagramCode(html: string, diagramId: string, code: string): string | null {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  if (article === null) return null;
  let changed = false;
  walk(article, (element) => {
    if (!isDiagram(element)) return true;
    if (attributeValueOf(element, "data-id") !== diagramId) return false;
    const target = childElements(element).find((child) => child.tagName === "pre");
    const codeElement = target === undefined ? undefined : childElements(target).find((child) => child.tagName === "code");
    if (codeElement !== undefined) {
      replaceChildren(codeElement, [createTextNode(code, codeElement)]);
      changed = true;
    }
    return false;
  });
  return changed ? serializeFragment(fragment) : null;
}
