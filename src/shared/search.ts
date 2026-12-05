/** 검색 결과의 형식. main(색인)과 renderer(검색 패널·백링크)가 함께 쓴다. */

/** 색인 칸. 결과의 배지로 보인다(설계서 6.2절). */
export type SearchField = "title" | "category" | "captions" | "body" | "code";

export interface SearchSnippet {
  readonly text: string;
  /** text 안에서 찾은 부분 [시작, 끝) */
  readonly ranges: readonly (readonly [number, number])[];
  /** 앞뒤가 잘렸다(… 를 붙인다) */
  readonly cutBefore: boolean;
  readonly cutAfter: boolean;
}

export interface SearchHit {
  readonly id: string | null;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
  /** 카테고리 표시명을 이은 것("개발환경 구축 / 심화") */
  readonly categoryTitles: string;
  /** 어느 칸에서 찾았는가 */
  readonly fields: readonly SearchField[];
  /** 찾은 줄들(노트마다 몇 줄까지). 누르면 노트에서 그 줄로 간다 */
  readonly lines: readonly SearchLine[];
  /** 보이지 않은 나머지 찾은 줄 수 */
  readonly moreLines: number;
  /** 제목·폴더 이름에서만 찾았을 때 보일 본문 첫 줄 */
  readonly lead: SearchSnippet | null;
}

/** 노트 안에서 찾은 한 줄 */
export interface SearchLine {
  /** 어느 칸의 줄인가. 본문이 아니면 결과에 작게 밝힌다 */
  readonly field: SearchField;
  readonly snippet: SearchSnippet;
  /** 줄 전체. 노트를 열어 이 줄을 찾아간다 */
  readonly text: string;
}

export interface LinkedNote {
  readonly id: string;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
}

/** 저장 형식에 맞지 않아 앱이 읽기 전용으로 여는 노트. 업데이트 뒤나 파일을 밖에서 고친 뒤에 생긴다 */
export interface UnreadableNote {
  readonly id: string | null;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
  /** 첫 번째 이유와 나머지 수("허용되지 않은 태그: font 외 2곳") */
  readonly reason: string;
}

/** 찾을 곳을 한 칸으로 좁힌다 */
export type SearchFieldFilter = "title" | "body" | "code" | "captions";

export interface SearchOptions {
  /** 이 카테고리 아래만. 빈 문자열이나 없으면 전체. */
  readonly scope?: string;
  /** 이 칸에서만. 없으면 모든 칸 */
  readonly field?: SearchFieldFilter;
  readonly limit?: number;
}
