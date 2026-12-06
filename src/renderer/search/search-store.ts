import { create } from "zustand";
import type { SearchFieldFilter, SearchHit } from "@shared/search/index.js";
import { reportError } from "../shell/notice-store.js";
import { searchText } from "./messages/index.js";

export type SearchScope = "all" | "category";

interface SearchState {
  /** 왼쪽 패널이 검색 화면이다 */
  readonly open: boolean;
  readonly query: string;
  readonly scope: SearchScope;
  /** 범위가 "category" 일 때의 카테고리 경로 */
  readonly scopePath: string;
  /** 찾을 곳. null 이면 모든 칸 */
  readonly field: SearchFieldFilter | null;
  readonly results: readonly SearchHit[];
  /** results 가 이 검색어의 결과다. 입력 중에는 query 와 다르다 */
  readonly searchedQuery: string;
  readonly active: number;
  /** 검색창에 초점을 다시 줄 때 올린다 */
  readonly focusRequest: number;

  openPanel(): void;
  closePanel(): void;
  setQuery(query: string): void;
  setScope(scope: SearchScope, scopePath: string): void;
  setField(field: SearchFieldFilter | null): void;
  setActive(index: number): void;
  /** 지금 검색어로 다시 묻는다. 색인이 바뀌었을 때도 부른다 */
  run(): Promise<void>;
}

let latestRequest = 0;

export const useSearchStore = create<SearchState>()((set, get) => ({
  open: false,
  query: "",
  scope: "all",
  scopePath: "",
  field: null,
  results: [],
  searchedQuery: "",
  active: 0,
  focusRequest: 0,

  openPanel: () => set((state) => ({ open: true, focusRequest: state.focusRequest + 1 })),
  closePanel: () => set({ open: false }),
  setQuery: (query) => set({ query }),
  setScope: (scope, scopePath) => {
    set({ scope, scopePath });
    void get().run();
  },
  setField: (field) => {
    set({ field });
    void get().run();
  },
  setActive: (index) => set({ active: index }),

  async run() {
    const { query, scope, scopePath, field } = get();
    const request = ++latestRequest;
    if (query.trim() === "") {
      set({ results: [], searchedQuery: "", active: 0 });
      return;
    }
    try {
      const results = await window.devnote.search.query(query, {
        ...(scope === "category" ? { scope: scopePath } : {}),
        ...(field === null ? {} : { field }),
      });
      if (request !== latestRequest) return;
      const sameQuery = get().searchedQuery === query;
      // 같은 검색어를 다시 물었으면(저장·색인 갱신) 고른 줄을 지킨다. 줄 수에 맞춰 자르는 것은 화면이 한다
      set({ results, searchedQuery: query, active: sameQuery ? get().active : 0 });
    } catch (cause) {
      if (request === latestRequest) reportError(searchText().searchFailed, cause);
    }
  },
}));
