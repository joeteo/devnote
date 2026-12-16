import { schemaText } from "./messages/index.js";
import { normalizeStyleAttribute } from "./style.js";
import {
  DOCUMENT_HEADER,
  attributeNamesOf,
  attributeValueOf,
  childElementsOf,
  childNodesOf,
  childrenFor,
  findArticle,
  isElement,
  isTextNode,
  type ParsedChildNode,
  type ParsedElement,
  type ParsedFragment,
} from "./parse.js";
import type { ElementRule } from "./types.js";
import {
  ELEMENT_RULES,
  FOOTNOTE_ELEMENT_RULES,
  isVoidTag,
  policyKeepsWhitespace,
  resolveElementKey,
} from "./whitelist.js";

const INDENT = "  ";

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttributeValue(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

function ruleFor(key: string, inFootnotes: boolean): ElementRule {
  const rule = inFootnotes
    ? FOOTNOTE_ELEMENT_RULES[key] ?? ELEMENT_RULES[key]
    : ELEMENT_RULES[key];
  if (rule === undefined) throw new Error(schemaText().noRuleForElement(key));
  return rule;
}

function keyOf(element: ParsedElement): string {
  const key = resolveElementKey(element.tagName, attributeNamesOf(element));
  if (key === null) throw new Error(schemaText().elementNotWhitelisted(element.tagName));
  return key;
}

/** 속성을 규칙에 선언된 순서로 직렬화한다. 이것이 정규 순서다. */
function serializeAttributes(element: ParsedElement, rule: ElementRule): string {
  return rule.attributes
    .map((name) => {
      const raw = attributeValueOf(element, name);
      if (raw === undefined) return "";
      const value = name === "style" ? normalizeStyleAttribute(raw) : raw;
      return ` ${name}="${escapeAttributeValue(value)}"`;
    })
    .join("");
}

function openTag(element: ParsedElement, rule: ElementRule): string {
  return `<${element.tagName}${serializeAttributes(element, rule)}>`;
}

/** 인라인 요소와 텍스트를 한 줄로 이어 붙인다. 공백을 새로 넣지 않는다. */
function serializeInlineContent(
  nodes: readonly ParsedChildNode[],
  inFootnotes: boolean,
): string {
  const trimmed = nodes.map((node, index) => {
    if (!isTextNode(node)) return node;
    let value = node.value;
    if (index === 0) value = value.replace(/^\s+/, "");
    if (nodes.length - index === 1) value = value.replace(/\s+$/, "");
    return { ...node, value };
  });

  return trimmed
    .map((node) => {
      if (isTextNode(node)) return escapeText(node.value);
      if (!isElement(node)) return "";

      const key = keyOf(node);
      const rule = ruleFor(key, inFootnotes);
      if (isVoidTag(node.tagName)) return openTag(node, rule);
      if (rule.children.kind === "empty") {
        return `${openTag(node, rule)}</${node.tagName}>`;
      }
      const nested = childrenFor(node, policyKeepsWhitespace(rule.children));
      const inner = serializeInlineContent(nested, inFootnotes);
      return `${openTag(node, rule)}${inner}</${node.tagName}>`;
    })
    .join("");
}

/** pre 는 내부 공백이 의미를 가지므로 들여쓰기하지 않고 그대로 둔다. */
function serializePreformatted(element: ParsedElement, indent: string): string {
  const code = childElementsOf(element)[0];
  if (code === undefined) throw new Error(schemaText().preWithoutCode);

  const rule = ruleFor("code", false);
  const text = childNodesOf(code)
    .filter(isTextNode)
    .map((node) => node.value)
    .join("")
    .replace(/^\n/, "");

  return `${indent}${openTag(element, ruleFor("pre", false))}${openTag(code, rule)}${escapeText(text)}</code></pre>`;
}

function serializeBlock(
  element: ParsedElement,
  depth: number,
  inFootnotes: boolean,
): readonly string[] {
  const indent = INDENT.repeat(depth);
  const key = keyOf(element);
  const rule = ruleFor(key, inFootnotes);
  const nextInFootnotes = inFootnotes || key === "section[data-footnotes]";

  if (isVoidTag(element.tagName)) return [`${indent}${openTag(element, rule)}`];
  if (key === "pre") return [serializePreformatted(element, indent)];
  if (rule.children.kind === "empty") {
    return [`${indent}${openTag(element, rule)}</${element.tagName}>`];
  }

  const children = childrenFor(element, policyKeepsWhitespace(rule.children));
  const hasBlockChild = children.some(
    (child) => isElement(child) && ruleFor(keyOf(child), nextInFootnotes).block,
  );

  if (!hasBlockChild) {
    const inner = serializeInlineContent(children, nextInFootnotes);
    return [`${indent}${openTag(element, rule)}${inner}</${element.tagName}>`];
  }

  const parts = partitionChildren(children, depth, nextInFootnotes);
  const childIndent = INDENT.repeat(depth + 1);
  const lines: string[] = [];

  // 첫 조각이 인라인이면 여는 태그와 같은 줄에 둔다.
  const leading = parts[0];
  const hasLeadingInline = leading !== undefined && leading.inline;
  lines.push(
    hasLeadingInline
      ? `${indent}${openTag(element, rule)}${leading.text}`
      : `${indent}${openTag(element, rule)}`,
  );

  for (const part of parts.slice(hasLeadingInline ? 1 : 0)) {
    if (part.inline) lines.push(`${childIndent}${part.text}`);
    else lines.push(...part.lines);
  }

  lines.push(`${indent}</${element.tagName}>`);
  return lines;
}

type ContentPart =
  | { readonly inline: true; readonly text: string }
  | { readonly inline: false; readonly lines: readonly string[] };

/** 인라인 묶음과 블록 자식을 등장 순서대로 조각낸다. */
function partitionChildren(
  children: readonly ParsedChildNode[],
  depth: number,
  inFootnotes: boolean,
): readonly ContentPart[] {
  const parts: ContentPart[] = [];
  let inlineRun: ParsedChildNode[] = [];

  const flushInlineRun = (): void => {
    if (inlineRun.length === 0) return;
    const text = serializeInlineContent(inlineRun, inFootnotes);
    if (text !== "") parts.push({ inline: true, text });
    inlineRun = [];
  };

  for (const child of children) {
    if (isElement(child) && ruleFor(keyOf(child), inFootnotes).block) {
      flushInlineRun();
      parts.push({ inline: false, lines: serializeBlock(child, depth + 1, inFootnotes) });
      continue;
    }
    inlineRun.push(child);
  }
  flushInlineRun();

  return parts;
}

export function serializeFragment(fragment: ParsedFragment): string {
  const article = findArticle(fragment);
  if (article === null) throw new Error(schemaText().missingArticle);
  return `${DOCUMENT_HEADER}\n${serializeBlock(article, 0, false).join("\n")}\n`;
}
