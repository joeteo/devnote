import { validateAnchor, validateAttributeValue } from "./attribute-values.js";
import { validateFootnotes } from "./footnotes.js";
import {
  attributeNamesOf,
  attributeValueOf,
  childElementsOf,
  childrenFor,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  type ParsedChildNode,
  type ParsedElement,
  type ParsedFragment,
} from "./parse.js";
import { schemaText } from "./messages/index.js";
import type { ElementRule, ValidationResult, Violation } from "./types.js";
import {
  ELEMENT_RULES,
  FOOTNOTE_ELEMENT_RULES,
  isBlockKey,
  isInlineKey,
  policyKeepsWhitespace,
  resolveElementKey,
} from "./whitelist.js";

function ruleFor(key: string, inFootnotes: boolean): ElementRule | undefined {
  if (inFootnotes) return FOOTNOTE_ELEMENT_RULES[key] ?? ELEMENT_RULES[key];
  return ELEMENT_RULES[key];
}

/** 같은 태그가 여러 개면 1부터 번호를 붙인다. */
function childPathsOf(
  parentPath: string,
  children: readonly ParsedChildNode[],
): readonly string[] {
  const totals = new Map<string, number>();
  for (const child of children) {
    if (!isElement(child)) continue;
    totals.set(child.tagName, (totals.get(child.tagName) ?? 0) + 1);
  }

  const seen = new Map<string, number>();
  return children.map((child) => {
    if (!isElement(child)) return `${parentPath} > #text`;
    const index = (seen.get(child.tagName) ?? 0) + 1;
    seen.set(child.tagName, index);
    const suffix = 1 < (totals.get(child.tagName) ?? 0) ? `:${index}` : "";
    return `${parentPath} > ${child.tagName}${suffix}`;
  });
}

function checkAttributes(
  element: ParsedElement,
  key: string,
  rule: ElementRule,
  path: string,
  inFootnotes: boolean,
  violations: Violation[],
): void {
  for (const attribute of element.attrs) {
    if (!rule.attributes.includes(attribute.name)) {
      violations.push({
        kind: "disallowedAttribute",
        path,
        detail: schemaText().attributeNotAllowed(key, attribute.name),
      });
      continue;
    }
    const problem = validateAttributeValue(key, attribute.name, attribute.value, inFootnotes);
    if (problem !== null) {
      violations.push({
        kind: problem.kind,
        path,
        detail: `${attribute.name}: ${problem.detail}`,
      });
    }
  }

  if (key === "a") {
    const problem = validateAnchor(attributeValueOf(element, "href"), attributeValueOf(element, "data-file"));
    if (problem !== null) violations.push({ kind: problem.kind, path, detail: `href: ${problem.detail}` });
  }

  const names = attributeNamesOf(element);
  for (const required of rule.requiredAttributes ?? []) {
    if (names.includes(required)) continue;
    violations.push({
      kind: "missingAttribute",
      path,
      detail: schemaText().requiredAttributeMissing(key, required),
    });
  }
}

function textAllowedIn(rule: ElementRule): boolean {
  const kind = rule.children.kind;
  return kind === "text" || kind === "inline" || kind === "mixed";
}

function childElementAllowed(rule: ElementRule, childKey: string): boolean {
  switch (rule.children.kind) {
    case "empty":
    case "text":
      return false;
    case "inline":
      return isInlineKey(childKey);
    case "blocks":
      return isBlockKey(childKey);
    case "elements":
      return rule.children.allowed.includes(childKey);
    case "mixed":
      return isInlineKey(childKey) || rule.children.blocks.includes(childKey);
    case "titledBlocks":
      return childKey === rule.children.title || isBlockKey(childKey);
  }
}

function describeChildPolicy(rule: ElementRule): string {
  const text = schemaText();
  switch (rule.children.kind) {
    case "empty":
      return text.policyEmpty;
    case "text":
      return text.policyText;
    case "inline":
      return text.policyInline;
    case "blocks":
      return text.policyBlocks;
    case "elements":
      return text.policyElements(rule.children.allowed.join(", "));
    case "mixed":
      return text.policyMixed(rule.children.blocks.join(", "));
    case "titledBlocks":
      return text.policyTitledBlocks(rule.children.title);
  }
}

function checkStructure(
  element: ParsedElement,
  key: string,
  path: string,
  childKeys: readonly (string | null)[],
  violations: Violation[],
): void {
  const present = childKeys.filter((childKey): childKey is string => childKey !== null);

  if (key === "figure") {
    const valid =
      present.length === 1
        ? present[0] === "img"
        : present.length === 2 && present[0] === "img" && present[1] === "figcaption";
    if (!valid) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().figureStructure,
      });
    }
    return;
  }

  const policy = ELEMENT_RULES[key]?.children;
  if (policy?.kind === "titledBlocks") {
    const title = policy.title;
    const valid = present.length >= 2 && present[0] === title && present.filter((childKey) => childKey === title).length === 1;
    if (!valid) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().titledBlocksStructure(key, title),
      });
    }
    return;
  }

  if (key === "figure[data-diagram]") {
    const valid =
      present.length === 1
        ? present[0] === "pre"
        : present.length === 2 && present[0] === "pre" && present[1] === "figcaption";
    if (!valid) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().diagramStructure,
      });
    }
    return;
  }

  if (key === "div[data-figgroup]") {
    const declared = Number(attributeValueOf(element, "data-figgroup") ?? "0");
    const actual = present.filter((childKey) => childKey === "figure").length;
    if (declared !== actual) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().figureGroupCount(declared, actual),
      });
    }
    return;
  }

  if (key === "table") {
    const valid =
      (present.length === 1 && present[0] === "tbody") ||
      (present.length === 2 && present[0] === "thead" && present[1] === "tbody");
    if (!valid) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().tableStructure,
      });
    }
    return;
  }

  if (key === "pre") {
    if (present.length !== 1 || present[0] !== "code") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().preStructure,
      });
    }
    return;
  }

  if (key === "section[data-footnotes]") {
    if (present.length !== 1 || present[0] !== "ol") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().footnoteSectionStructure,
      });
    }
    return;
  }

  if (key === "article") {
    const headingCount = present.filter((childKey) => childKey === "h1").length;
    if (headingCount !== 1) {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().titleHeadingCount(headingCount),
      });
      return;
    }
    if (present[0] !== "h1") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: schemaText().titleHeadingFirst,
      });
    }
  }
}

function checkElement(
  element: ParsedElement,
  path: string,
  parentKey: string | null,
  inFootnotes: boolean,
  violations: Violation[],
): void {
  const key = resolveElementKey(element.tagName, attributeNamesOf(element));
  if (key === null) {
    violations.push({
      kind: "disallowedElement",
      path,
      detail: schemaText().elementNotAllowed(element.tagName),
    });
    return;
  }

  const rule = ruleFor(key, inFootnotes);
  if (rule === undefined) {
    violations.push({
      kind: "disallowedElement",
      path,
      detail: schemaText().noRuleFor(key),
    });
    return;
  }

  checkAttributes(element, key, rule, path, inFootnotes, violations);

  if (key === "h1" && parentKey !== "article") {
    violations.push({
      kind: "invalidStructure",
      path,
      detail: schemaText().nestedTitleHeading,
    });
  }

  if (key === "code" && parentKey === "pre") {
    if (attributeValueOf(element, "data-lang") === undefined) {
      violations.push({
        kind: "missingAttribute",
        path,
        detail: schemaText().codeLanguageMissing,
      });
    }
  }

  const children = childrenFor(element, policyKeepsWhitespace(rule.children));
  const paths = childPathsOf(path, children);
  const childKeys: (string | null)[] = [];
  const nextInFootnotes = inFootnotes || key === "section[data-footnotes]";

  children.forEach((child, index) => {
    const childPath = paths[index] ?? path;

    if (isTextNode(child)) {
      childKeys.push(null);
      if (!textAllowedIn(rule)) {
        violations.push({
          kind: "invalidStructure",
          path: childPath,
          detail: schemaText().textNotAllowed(key, describeChildPolicy(rule)),
        });
      }
      return;
    }
    if (!isElement(child)) {
      childKeys.push(null);
      return;
    }

    const childKey = resolveElementKey(child.tagName, attributeNamesOf(child));
    childKeys.push(childKey);

    if (childKey !== null && !childElementAllowed(rule, childKey)) {
      violations.push({
        kind: "invalidStructure",
        path: childPath,
        detail: schemaText().childNotAllowed(key, describeChildPolicy(rule), child.tagName),
      });
      return;
    }
    checkElement(child, childPath, key, nextInFootnotes, violations);
  });

  if (rule.children.kind === "empty" && children.length > 0) {
    violations.push({
      kind: "invalidStructure",
      path,
      detail: schemaText().childrenNotAllowed(key),
    });
  }

  checkStructure(element, key, path, childKeys, violations);
}

export function validateFragment(fragment: ParsedFragment): readonly Violation[] {
  const violations: Violation[] = [];
  const elements = childElementsOf(fragment);

  if (elements.length === 0) {
    violations.push({
      kind: "invalidStructure",
      path: "",
      detail: schemaText().documentWithoutArticle,
    });
    return violations;
  }
  if (elements.length > 1) {
    violations.push({
      kind: "invalidStructure",
      path: "",
      detail: schemaText().topLevelCount(elements.length),
    });
  }

  const article = findArticle(fragment);
  if (article === null) {
    violations.push({
      kind: "invalidStructure",
      path: "",
      detail: schemaText().topLevelNotArticle,
    });
    return violations;
  }

  checkElement(article, "article", null, false, violations);

  // 요소 검증이 통과한 뒤에만 각주 짝을 본다. 구조가 깨진 상태의 짝 검사는 의미가 없다.
  if (violations.length === 0) violations.push(...validateFootnotes(article));

  return violations;
}

export function validateDocument(html: string): ValidationResult {
  const violations = validateFragment(parseDocumentFragment(html));
  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}
