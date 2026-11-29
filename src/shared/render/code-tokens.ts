import { createHighlighterCore, type HighlighterCore, type ThemedToken } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { CODE_LANGUAGES } from "./code-languages.js";

/** 편집기와 내보내기가 같은 테마를 쓴다. 코드블록은 라이트·다크 모두 어두운 바탕이다. */
export const CODE_THEME = "one-dark-pro";

let highlighter: Promise<HighlighterCore> | null = null;
const loading = new Map<string, Promise<void>>();

export function codeHighlighter(): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({
    themes: [import("shiki/themes/one-dark-pro.mjs")],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  });
  return highlighter;
}

/** 색을 입힐 수 있는 언어인가. 목록에 없거나 일반 텍스트면 아니다. */
export function isHighlightable(language: string): boolean {
  return CODE_LANGUAGES.some((candidate) => candidate.id === language && candidate.load !== undefined);
}

/** 그 언어 문법을 한 번만 불러온다. */
export function loadCodeLanguage(id: string): Promise<void> {
  const known = loading.get(id);
  if (known !== undefined) return known;
  const load = CODE_LANGUAGES.find((candidate) => candidate.id === id)?.load;
  const pending =
    load === undefined
      ? Promise.resolve()
      : codeHighlighter().then(async (instance) => {
          await instance.loadLanguage((await load()).default);
        });
  loading.set(id, pending);
  return pending;
}

/** 같은 코드를 다시 칠하지 않는다. 편집기는 글자를 칠 때마다 문서 전체를 다시 훑는다. */
const tokenCache = new Map<string, ThemedToken[][]>();
const CACHE_LIMIT = 200;

/** 색 입힌 코드 HTML(줄은 \n). 편집기 장식과 같이 글자색만 입힌다. 그 언어 문법을 먼저 불러 두어야 한다. */
export function highlightedHtml(instance: HighlighterCore, code: string, language: string): string {
  const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return codeTokens(instance, code, language)
    .map((line) =>
      line.map((token) => (token.color === undefined || token.content.trim() === "" ? escape(token.content) : `<span style="color: ${token.color}">${escape(token.content)}</span>`)).join(""),
    )
    .join("\n");
}

/** 줄마다 토큰. 그 언어 문법을 먼저 불러 두어야 한다. */
export function codeTokens(instance: HighlighterCore, code: string, language: string): ThemedToken[][] {
  const key = language + "|" + code;
  const cached = tokenCache.get(key);
  if (cached !== undefined) return cached;
  const tokens = instance.codeToTokensBase(code, { lang: language, theme: CODE_THEME });
  if (tokenCache.size >= CACHE_LIMIT) tokenCache.delete(tokenCache.keys().next().value as string);
  tokenCache.set(key, tokens);
  return tokens;
}
