import {
  attributeValueOf,
  childElementsOf,
  createTextNode,
  replaceChildren,
  setAttributeValue,
  type ParsedElement,
} from "./parse.js";
import type { Violation } from "./types.js";

const FOOTNOTES_PATH = "article > section[data-footnotes]";

function isFootnotesSection(element: ParsedElement): boolean {
  return (
    "section" === element.tagName &&
    element.attrs.some((attribute) => "data-footnotes" === attribute.name)
  );
}

export function findFootnotesSection(article: ParsedElement): ParsedElement | null {
  return childElementsOf(article).find(isFootnotesSection) ?? null;
}

/** 본문의 각주 참조를 문서 순서로 모은다. 각주 영역 내부는 제외한다. */
export function collectFootnoteReferences(
  article: ParsedElement,
): readonly ParsedElement[] {
  const references: ParsedElement[] = [];

  const walk = (element: ParsedElement): void => {
    if (isFootnotesSection(element)) return;
    if ("sup" === element.tagName && undefined !== attributeValueOf(element, "data-fn")) {
      references.push(element);
      return;
    }
    for (const child of childElementsOf(element)) walk(child);
  };

  for (const child of childElementsOf(article)) walk(child);
  return references;
}

function footnoteListOf(section: ParsedElement): ParsedElement | null {
  return childElementsOf(section).find((element) => "ol" === element.tagName) ?? null;
}

function violation(path: string, detail: string): Violation {
  return { kind: "footnoteMismatch", path, detail };
}

/** 참조와 항목을 짝지은 결과. 성공하면 적용할 순서를 담는다. */
type FootnotePlan =
  | {
      readonly ok: true;
      readonly references: readonly ParsedElement[];
      readonly list: ParsedElement | null;
      readonly ordered: readonly ParsedElement[];
    }
  | { readonly ok: false; readonly violations: readonly Violation[] };

function pairReferencesWithItems(
  references: readonly ParsedElement[],
  list: ParsedElement,
): FootnotePlan {
  const itemsById = new Map<string, ParsedElement>();
  for (const item of childElementsOf(list)) {
    const id = attributeValueOf(item, "id");
    if (undefined !== id) itemsById.set(id, item);
  }

  const violations: Violation[] = [];
  const ordered: ParsedElement[] = [];
  const consumed = new Set<string>();

  for (const reference of references) {
    const number = attributeValueOf(reference, "data-fn") ?? "";
    const id = `fn-${number}`;
    const path = `article … sup[data-fn="${number}"]`;
    const item = itemsById.get(id);

    if (undefined === item) {
      violations.push(violation(path, `참조한 각주 항목 #${id} 가 없다`));
      continue;
    }
    if (consumed.has(id)) {
      violations.push(
        violation(path, `각주 #${id} 를 두 번 참조했다. 각주는 한 번만 참조할 수 있다`),
      );
      continue;
    }
    consumed.add(id);
    ordered.push(item);
  }

  for (const id of itemsById.keys()) {
    if (consumed.has(id)) continue;
    violations.push(
      violation(`${FOOTNOTES_PATH} > ol > li#${id}`, "본문에서 참조하지 않는 각주 항목이다"),
    );
  }

  return 0 < violations.length ? { ok: false, violations } : { ok: true, references, list, ordered };
}

function planFootnotes(article: ParsedElement): FootnotePlan {
  const references = collectFootnoteReferences(article);
  const section = findFootnotesSection(article);

  if (0 === references.length) {
    if (null === section) return { ok: true, references, list: null, ordered: [] };
    const list = footnoteListOf(section);
    const orphanCount = null === list ? 0 : childElementsOf(list).length;
    if (0 === orphanCount) return { ok: true, references, list, ordered: [] };
    return {
      ok: false,
      violations: [
        violation(FOOTNOTES_PATH, `본문에서 참조하지 않는 각주 항목이 ${orphanCount}개 있다`),
      ],
    };
  }

  if (null === section) {
    return {
      ok: false,
      violations: [
        violation(
          "article",
          `각주 참조가 ${references.length}개 있으나 section[data-footnotes] 가 없다`,
        ),
      ],
    };
  }

  const list = footnoteListOf(section);
  if (null === list) {
    return { ok: false, violations: [violation(FOOTNOTES_PATH, "각주 영역에 ol 이 없다")] };
  }

  return pairReferencesWithItems(references, list);
}

/** 각주 참조와 항목의 짝만 확인한다. 문서를 바꾸지 않는다. */
export function validateFootnotes(article: ParsedElement): readonly Violation[] {
  const plan = planFootnotes(article);
  return plan.ok ? [] : plan.violations;
}

/**
 * 각주 번호를 문서 순서로 1부터 다시 매기고 항목 순서도 맞춘다.
 * 짝이 맞지 않으면 아무것도 바꾸지 않고 위반을 반환한다.
 */
export function renumberFootnotes(article: ParsedElement): readonly Violation[] {
  const plan = planFootnotes(article);
  if (!plan.ok) return plan.violations;
  if (null === plan.list || 0 === plan.references.length) return [];

  plan.references.forEach((reference, index) => {
    const number = String(index + 1);
    setAttributeValue(reference, "data-fn", number);
    replaceChildren(reference, [createTextNode(number, reference)]);
  });

  plan.ordered.forEach((item, index) => setAttributeValue(item, "id", `fn-${index + 1}`));
  replaceChildren(plan.list, plan.ordered);

  return [];
}
