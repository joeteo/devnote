import { validateAttributeValue } from "./attribute-values.js";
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
        detail: `${key} 에 허용되지 않은 속성 "${attribute.name}"`,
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

  const names = attributeNamesOf(element);
  for (const required of rule.requiredAttributes ?? []) {
    if (names.includes(required)) continue;
    violations.push({
      kind: "missingAttribute",
      path,
      detail: `${key} 에 필수 속성 "${required}" 가 없다`,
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
  }
}

function describeChildPolicy(rule: ElementRule): string {
  switch (rule.children.kind) {
    case "empty":
      return "자식을 가질 수 없다";
    case "text":
      return "텍스트만 가질 수 있다";
    case "inline":
      return "인라인 요소만 가질 수 있다";
    case "blocks":
      return "블록 요소만 가질 수 있다";
    case "elements":
      return `${rule.children.allowed.join(", ")} 만 가질 수 있다`;
    case "mixed":
      return `인라인 요소와 ${rule.children.blocks.join(", ")} 만 가질 수 있다`;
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
        detail: "figure 는 img 하나와 선택적 figcaption 으로만 구성된다",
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
        detail: "다이어그램은 pre 하나와 선택적 figcaption 으로만 구성된다",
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
        detail: `data-figgroup 은 ${declared} 인데 figure 가 ${actual} 개다`,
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
        detail: "table 은 tbody 하나, 또는 thead 다음 tbody 로만 구성된다",
      });
    }
    return;
  }

  if (key === "pre") {
    if (present.length !== 1 || present[0] !== "code") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: "pre 는 code 하나만 가진다",
      });
    }
    return;
  }

  if (key === "section[data-footnotes]") {
    if (present.length !== 1 || present[0] !== "ol") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: "각주 영역은 ol 하나만 가진다",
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
        detail: `article 은 h1 을 정확히 하나 가져야 한다 (현재 ${headingCount}개)`,
      });
      return;
    }
    if (present[0] !== "h1") {
      violations.push({
        kind: "invalidStructure",
        path,
        detail: "h1 은 article 의 첫 자식이어야 한다",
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
      detail: `<${element.tagName}> 은 허용되지 않는다 (구분 속성이 없거나 화이트리스트에 없다)`,
    });
    return;
  }

  const rule = ruleFor(key, inFootnotes);
  if (rule === undefined) {
    violations.push({
      kind: "disallowedElement",
      path,
      detail: `${key} 에 대한 규칙이 없다`,
    });
    return;
  }

  checkAttributes(element, key, rule, path, inFootnotes, violations);

  if (key === "h1" && parentKey !== "article") {
    violations.push({
      kind: "invalidStructure",
      path,
      detail: "h1 은 article 직계에만 올 수 있다. 본문 제목은 h2 부터 쓴다",
    });
  }

  if (key === "code" && parentKey === "pre") {
    if (attributeValueOf(element, "data-lang") === undefined) {
      violations.push({
        kind: "missingAttribute",
        path,
        detail: "코드블록의 code 는 data-lang 이 필요하다",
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
          detail: `${key} 는 ${describeChildPolicy(rule)}. 텍스트를 직접 가질 수 없다`,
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
        detail: `${key} 는 ${describeChildPolicy(rule)}. <${child.tagName}> 은 올 수 없다`,
      });
      return;
    }
    checkElement(child, childPath, key, nextInFootnotes, violations);
  });

  if (rule.children.kind === "empty" && children.length > 0) {
    violations.push({
      kind: "invalidStructure",
      path,
      detail: `${key} 는 자식을 가질 수 없다`,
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
      detail: "문서에 article 요소가 없다",
    });
    return violations;
  }
  if (elements.length > 1) {
    violations.push({
      kind: "invalidStructure",
      path: "",
      detail: `최상위 요소는 article 하나여야 한다 (현재 ${elements.length}개)`,
    });
  }

  const article = findArticle(fragment);
  if (article === null) {
    violations.push({
      kind: "invalidStructure",
      path: "",
      detail: "최상위 요소가 article 이 아니다",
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
