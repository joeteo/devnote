import katex from "katex";

/** 편집기와 내보내기가 같은 설정으로 그린다. 틀린 LaTeX 는 빨간 원문으로 보인다. */
export const MATH_RENDER_OPTIONS = { throwOnError: false, output: "html" } as const;

export function mathToHtml(latex: string, displayMode: boolean): string {
  return katex.renderToString(latex, { ...MATH_RENDER_OPTIONS, displayMode });
}
