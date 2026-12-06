import { parseSearchQuery } from "@shared/search/query.js";

/** 검색어의 낱말들(따옴표·찾을 곳 접두사를 걷는다). 결과 제목에서 맞는 곳을 칠하는 데 쓴다. 검색과 같은 해석기를 쓴다 */
export function termsOf(query: string): readonly string[] {
  return parseSearchQuery(query).terms.map((term) => term.text.toLowerCase());
}
