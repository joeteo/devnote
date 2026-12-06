import { LOCALES } from "../i18n/index.js";
import type { SearchFieldFilter } from "./index.js";
import { searchQueryText } from "./messages/index.js";

/** 찾을 곳. 검색 화면의 칩으로 고르고, 검색어 앞 접두사(title:·제목: 등)로도 쓸 수 있다 */
export type PrefixField = SearchFieldFilter;

export interface SearchTerm {
  readonly text: string;
  /** 따옴표로 묶었다. 띄어쓰기까지 그대로 이어진 문구만 찾는다. */
  readonly phrase: boolean;
}

export interface SearchQuery {
  readonly terms: readonly SearchTerm[];
  /** 검색어 맨 앞 접두사. 모든 낱말에 걸린다. */
  readonly field: PrefixField | null;
}

/** 접두사 낱말(소문자) → 찾을 곳. 화면 언어와 관계없이 모든 언어의 접두사를 받는다(언어를 바꿔도 익힌 검색어가 그대로 듣는다) */
function prefixFields(): ReadonlyMap<string, PrefixField> {
  const fields = new Map<string, PrefixField>();
  for (const locale of LOCALES) {
    const text = searchQueryText.in(locale);
    fields.set(text.titlePrefix.toLowerCase(), "title");
    fields.set(text.bodyPrefix.toLowerCase(), "body");
    fields.set(text.codePrefix.toLowerCase(), "code");
    fields.set(text.captionsPrefix.toLowerCase(), "captions");
  }
  return fields;
}

/**
 * 검색어를 낱말로 나눈다. 모든 낱말이 들어 있는 노트만 찾는다(AND).
 * `"클럭 스트레칭"` 은 한 문구, `제목:` `코드:` `캡션:` 이 맨 앞에 오면 그 필드에서만 찾는다.
 */
export function parseSearchQuery(input: string): SearchQuery {
  let rest = input.trim();
  let field: PrefixField | null = null;
  const prefix = /^([^\s:"]+)\s*:\s*/.exec(rest);
  const prefixField = prefix === null ? undefined : prefixFields().get((prefix[1] ?? "").toLowerCase());
  if (prefix !== null && prefixField !== undefined) {
    field = prefixField;
    rest = rest.slice(prefix[0].length);
  }

  const terms: SearchTerm[] = [];
  const pattern = /"([^"]*)"?|(\S+)/g;
  for (const match of rest.matchAll(pattern)) {
    const phrase = match[1];
    if (phrase !== undefined) {
      const text = phrase.replace(/\s+/g, " ").trim();
      if (text !== "") terms.push({ text, phrase: true });
    } else if (match[2] !== undefined) {
      terms.push({ text: match[2], phrase: false });
    }
  }
  return { terms, field };
}

/** trigram 색인은 세 글자부터 찾는다. 그보다 짧으면 LIKE 로 훑는다(설계서 6.1절). */
export const TRIGRAM_MIN_LENGTH = 3;

export function usesTrigram(term: SearchTerm): boolean {
  return [...term.text].length >= TRIGRAM_MIN_LENGTH;
}
