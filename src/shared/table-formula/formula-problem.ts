/** 수식이 값을 못 내는 까닭. 문구는 formulaText().problem 이 만든다 */
export type FormulaProblem =
  | { readonly kind: "syntax" }
  | { readonly kind: "divideByZero" }
  | { readonly kind: "notNumber"; readonly address: string }
  | { readonly kind: "cycle" }
  | { readonly kind: "outside"; readonly address: string }
  | { readonly kind: "unknownFunction"; readonly name: string }
  | { readonly kind: "bitwiseNotInteger" }
  | { readonly kind: "shiftRange" }
  | { readonly kind: "deletedReference" }
  | { readonly kind: "errorIn"; readonly address: string }
  | { readonly kind: "rangeOutsideSum" }
  | { readonly kind: "hexNotInteger" };

export class FormulaError extends Error {
  constructor(readonly problem: FormulaProblem) {
    super(problem.kind);
  }
}
