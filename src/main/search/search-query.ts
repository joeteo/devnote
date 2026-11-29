import type { SearchFieldFilter } from "@shared/search.js";

/** 찾을 곳. 검색 화면의 칩으로 고르고, 검색어 앞 접두사(제목:·본문:·코드:·캡션:)로도 쓸 수 있다 */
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

const PREFIXES: Readonly<Record<string, PrefixField>> = { "제목": "title", "본문": "body", "코드": "code", "캡션": "captions" };

/**
 * 검색어를 낱말로 나눈다. 모든 낱말이 들어 있는 노트만 찾는다(AND).
 * `"클럭 스트레칭"` 은 한 문구, `제목:` `코드:` `캡션:` 이 맨 앞에 오면 그 필드에서만 찾는다.
 */
export function parseSearchQuery(input: string): SearchQuery {
  let rest = input.trim();
  let field: PrefixField | null = null;
  const prefix = /^(제목|본문|코드|캡션)\s*:\s*/.exec(rest);
  if (prefix !== null) {
    field = PREFIXES[prefix[1] ?? ""] ?? null;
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
