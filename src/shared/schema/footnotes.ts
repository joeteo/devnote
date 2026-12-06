import {
  attributeValueOf,
  childElementsOf,
  createTextNode,
  replaceChildren,
  setAttributeValue,
  type ParsedElement,
} from "./parse.js";
import { schemaText } from "./messages/index.js";
import type { Violation } from "./types.js";

const FOOTNOTES_PATH = "article > section[data-footnotes]";

function isFootnotesSection(element: ParsedElement): boolean {
  return (
    element.tagName === "section" &&
    element.attrs.some((attribute) => attribute.name === "data-footnotes")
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
    if (element.tagName === "sup" && attributeValueOf(element, "data-fn") !== undefined) {
      references.push(element);
      return;
    }
    for (const child of childElementsOf(element)) walk(child);
  };

  for (const child of childElementsOf(article)) walk(child);
  return references;
}

function footnoteListOf(section: ParsedElement): ParsedElement | null {
  return childElementsOf(section).find((element) => element.tagName === "ol") ?? null;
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
    if (id !== undefined) itemsById.set(id, item);
  }

  const violations: Violation[] = [];
  const ordered: ParsedElement[] = [];
  const consumed = new Set<string>();

  for (const reference of references) {
    const number = attributeValueOf(reference, "data-fn") ?? "";
    const id = `fn-${number}`;
    const path = `article … sup[data-fn="${number}"]`;
    const item = itemsById.get(id);

    if (item === undefined) {
      violations.push(violation(path, schemaText().footnoteTargetMissing(id)));
      continue;
    }
    if (consumed.has(id)) {
      violations.push(
        violation(path, schemaText().footnoteReferencedTwice(id)),
      );
      continue;
    }
    consumed.add(id);
    ordered.push(item);
  }

  for (const id of itemsById.keys()) {
    if (consumed.has(id)) continue;
    violations.push(
      violation(`${FOOTNOTES_PATH} > ol > li#${id}`, schemaText().footnoteUnreferenced),
    );
  }

  return violations.length > 0 ? { ok: false, violations } : { ok: true, references, list, ordered };
}

function planFootnotes(article: ParsedElement): FootnotePlan {
  const references = collectFootnoteReferences(article);
  const section = findFootnotesSection(article);

  if (references.length === 0) {
    if (section === null) return { ok: true, references, list: null, ordered: [] };
    const list = footnoteListOf(section);
    const orphanCount = list === null ? 0 : childElementsOf(list).length;
    if (orphanCount === 0) return { ok: true, references, list, ordered: [] };
    return {
      ok: false,
      violations: [
        violation(FOOTNOTES_PATH, schemaText().unreferencedFootnoteCount(orphanCount)),
      ],
    };
  }

  if (section === null) {
    return {
      ok: false,
      violations: [
        violation(
          "article",
          schemaText().footnoteSectionMissing(references.length),
        ),
      ],
    };
  }

  const list = footnoteListOf(section);
  if (list === null) {
    return { ok: false, violations: [violation(FOOTNOTES_PATH, schemaText().footnoteListMissing)] };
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
  if (plan.list === null || plan.references.length === 0) return [];

  plan.references.forEach((reference, index) => {
    const number = String(index + 1);
    setAttributeValue(reference, "data-fn", number);
    replaceChildren(reference, [createTextNode(number, reference)]);
  });

  plan.ordered.forEach((item, index) => setAttributeValue(item, "id", `fn-${index + 1}`));
  replaceChildren(plan.list, plan.ordered);

  return [];
}
