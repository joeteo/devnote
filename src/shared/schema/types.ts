/** 스키마 위반 종류 */
export type ViolationKind =
  | "disallowedElement"
  | "disallowedAttribute"
  | "missingAttribute"
  | "invalidAttributeValue"
  | "disallowedStyleProperty"
  | "invalidStructure"
  | "footnoteMismatch";

export interface Violation {
  readonly kind: ViolationKind;
  /** 위반 지점 경로. 예: "article > ul:2 > li:1 > span" */
  readonly path: string;
  readonly detail: string;
}

export type ValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly violations: readonly Violation[] };

export type NormalizeResult =
  | { readonly ok: true; readonly html: string }
  | { readonly ok: false; readonly violations: readonly Violation[] };

/**
 * 자식 허용 정책.
 * - empty: 자식 없음
 * - text: 텍스트 노드만
 * - inline: 인라인 요소와 텍스트
 * - blocks: 블록 요소만
 * - elements: 명시한 요소만
 * - mixed: 인라인과 텍스트에 더해 명시한 블록 요소
 * - titledBlocks: 맨 앞에 제목 요소 하나, 그 뒤에 블록 요소
 */
export type ChildPolicy =
  | { readonly kind: "empty" }
  | { readonly kind: "text" }
  | { readonly kind: "inline" }
  | { readonly kind: "blocks" }
  | { readonly kind: "elements"; readonly allowed: readonly string[] }
  | { readonly kind: "mixed"; readonly blocks: readonly string[] }
  | { readonly kind: "titledBlocks"; readonly title: string };

export interface ElementRule {
  /** 허용 속성. 이 순서가 정규 직렬화의 속성 순서가 된다. */
  readonly attributes: readonly string[];
  readonly requiredAttributes?: readonly string[];
  readonly children: ChildPolicy;
  /** true 면 직렬화 시 줄을 나눈다. */
  readonly block: boolean;
}
