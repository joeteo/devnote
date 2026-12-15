import { parseFragment } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";

export type ParsedNode = DefaultTreeAdapterMap["node"];
export type ParsedChildNode = DefaultTreeAdapterMap["childNode"];
export type ParsedElement = DefaultTreeAdapterMap["element"];
export type ParsedTextNode = DefaultTreeAdapterMap["textNode"];
export type ParsedFragment = DefaultTreeAdapterMap["documentFragment"];

/** 파일 선두에 고정으로 붙는 헤더 */
export const DOCUMENT_HEADER = "<!-- devnote v1 -->";

export function parseDocumentFragment(html: string): ParsedFragment {
  return parseFragment(html);
}

export function isElement(node: ParsedNode): node is ParsedElement {
  return "tagName" in node;
}

export function isTextNode(node: ParsedNode): node is ParsedTextNode {
  return "#text" === node.nodeName;
}

export function isCommentNode(node: ParsedNode): boolean {
  return "#comment" === node.nodeName;
}

export function childNodesOf(node: ParsedNode): readonly ParsedChildNode[] {
  return "childNodes" in node ? node.childNodes : [];
}

export function childElementsOf(node: ParsedNode): readonly ParsedElement[] {
  return childNodesOf(node).filter(isElement);
}

export function attributeNamesOf(element: ParsedElement): readonly string[] {
  return element.attrs.map((attribute) => attribute.name);
}

export function attributeValueOf(
  element: ParsedElement,
  name: string,
): string | undefined {
  return element.attrs.find((attribute) => name === attribute.name)?.value;
}

export function setAttributeValue(
  element: ParsedElement,
  name: string,
  value: string,
): void {
  const existing = element.attrs.find((attribute) => name === attribute.name);
  if (existing === undefined) {
    element.attrs.push({ name, value });
    return;
  }
  existing.value = value;
}

export function removeAttribute(element: ParsedElement, name: string): void {
  element.attrs = element.attrs.filter((attribute) => attribute.name !== name);
}

export function isWhitespaceOnlyText(node: ParsedNode): boolean {
  return isTextNode(node) && node.value.trim() === "";
}

/**
 * 주석을 제거한 자식.
 * 블록 문맥에서는 공백만 있는 텍스트를 버리지만, 인라인 문맥에서는 남긴다.
 * 인라인 공백을 버리면 `<strong>a</strong> <strong>b</strong>` 가 붙어버린다.
 */
export function childrenFor(
  node: ParsedNode,
  keepWhitespaceText: boolean,
): readonly ParsedChildNode[] {
  return childNodesOf(node).filter((child) => {
    if (isCommentNode(child)) return false;
    return keepWhitespaceText || !isWhitespaceOnlyText(child);
  });
}

export function createTextNode(
  value: string,
  parentNode: ParsedElement,
): ParsedTextNode {
  return { nodeName: "#text", value, parentNode };
}

/** 자식을 통째로 교체하고 부모 참조를 맞춘다. */
export function replaceChildren(
  element: ParsedElement,
  children: readonly ParsedChildNode[],
): void {
  element.childNodes = [...children];
  for (const child of element.childNodes) child.parentNode = element;
}

/** 루트에서 article 요소를 찾는다. */
export function findArticle(fragment: ParsedFragment): ParsedElement | null {
  const elements = childElementsOf(fragment);
  const article = elements.find((element) => "article" === element.tagName);
  return article ?? null;
}
