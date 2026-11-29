import { ArrowLeft, Search } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import type { SearchField, SearchFieldFilter, SearchHit, SearchSnippet } from "@shared/search.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { categoryTrail, findNoteById, noteKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { useSearchStore } from "./search-store.js";
import "./search.css";

/** 설계서 6.3절: 타이핑하면서 결과가 바뀐다 */
const DEBOUNCE_MS = 120;

/** 미리보기가 본문이 아닌 곳에서 왔을 때 앞에 작게 밝힌다 */
const SOURCE_NAMES: Readonly<Partial<Record<SearchField, string>>> = {
  category: "폴더",
  captions: "캡션",
  code: "코드",
};

/** 검색어의 낱말들(따옴표·찾을 곳 접두사를 걷는다). 제목에서 맞는 곳을 칠하는 데 쓴다 */
function termsOf(query: string): readonly string[] {
  const rest = query.replace(/^(제목|본문|코드|캡션)\s*:\s*/, "");
  return [...rest.matchAll(/"([^"]*)"?|(\S+)/g)].map((match) => (match[1] ?? match[2] ?? "").trim().toLowerCase()).filter((term) => term !== "");
}

/** 글에서 낱말이 든 곳을 칠한다 */
function marked(text: string, terms: readonly string[]): ReactNode[] {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const term of terms) {
    for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length)) ranges.push([at, at + term.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start < at) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<em key={start}>{text.slice(start, end)}</em>);
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/** 찾을 곳 칩. null 은 모든 칸. 기본은 모두이고, 좁힐 때는 제목·코드·캡션 정도다 */
const FIELD_CHOICES: readonly { readonly field: SearchFieldFilter | null; readonly name: string }[] = [
  { field: null, name: "모두" },
  { field: "title", name: "제목" },
  { field: "code", name: "코드" },
  { field: "captions", name: "캡션" },
];

/**
 * "현재 카테고리": 트리에서 고른 것이 먼저다(카테고리면 그것, 노트면 그 노트의 카테고리).
 * 트리에서 고른 게 없으면 열린 노트의 카테고리.
 */
function currentCategory(): { readonly path: string; readonly title: string } | null {
  const tree = useTreeStore.getState();
  const focus = tree.selection.focus === null ? undefined : tree.index.get(tree.selection.focus);
  const openId = useWorkspaceStore.getState().openNoteId;
  const open = openId === null ? null : findNoteById(tree.index, openId);
  const path = focus?.kind === "category" ? focus.path : focus?.kind === "note" ? focus.categoryPath : (open?.categoryPath ?? null);
  if (path === null || path === "") return null;
  const trail = categoryTrail(tree.index, path);
  return { path, title: trail[trail.length - 1]?.title ?? path };
}

/** 노트 안에서 찾아 보일 말: 검색어 낱말 중 가장 긴 것 */
function revealTermOf(query: string): string {
  return [...termsOf(query)].sort((a, b) => b.length - a.length)[0] ?? "";
}

function openHit(hit: SearchHit, query: string): void {
  const tree = useTreeStore.getState();
  const node = tree.index.get(noteKey(hit.categoryPath, hit.fileName));
  const note = node?.kind === "note" ? node : hit.id === null ? null : findNoteById(tree.index, hit.id);
  if (note !== null) revealAndOpenNote(note, revealTermOf(query));
}

function Highlighted({ snippet, source }: { readonly snippet: SearchSnippet; readonly source: string | undefined }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of snippet.ranges) {
    if (start > at) parts.push(snippet.text.slice(at, start));
    parts.push(<em key={start}>{snippet.text.slice(start, end)}</em>);
    at = end;
  }
  if (at < snippet.text.length) parts.push(snippet.text.slice(at));
  return (
    <p className="search-snippet">
      {source !== undefined && <span className="search-source">{source}</span>}
      {snippet.cutBefore && "…"}
      {parts}
      {snippet.cutAfter && "…"}
    </p>
  );
}

/** 왼쪽 패널의 검색 화면. Esc·뒤로 단추로 트리에 돌아간다. */
export function SearchPanel() {
  const { query, scope, scopePath, field, results, searchedQuery, active, focusRequest } = useSearchStore();
  const store = useSearchStore.getState;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // 열린 노트·트리가 바뀌면 "현재 카테고리" 칩을 다시 그린다
  useWorkspaceStore((state) => state.openNoteId);
  useTreeStore((state) => state.selection);
  const index = useTreeStore((state) => state.index);
  const category = currentCategory();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequest]);

  useEffect(() => {
    const timer = window.setTimeout(() => void store().run(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, store]);

  // "현재 폴더" 는 트리에서 지금 고른 폴더를 따라간다. 고른 폴더가 없어지면 전체로 돌아간다
  useEffect(() => {
    if (scope !== "category") return;
    if (category === null) store().setScope("all", "");
    else if (category.path !== scopePath) store().setScope("category", category.path);
  }, [scope, scopePath, category?.path, store]);

  // 노트를 저장하거나 밖에서 바뀌면 결과를 새로 묻는다
  useEffect(() => window.devnote.search.onUpdated(() => void store().run()), [store]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, results]);

  const move = (delta: number): void => {
    if (results.length === 0) return;
    store().setActive((active + delta + results.length) % results.length);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = results[active];
      if (hit !== undefined) openHit(hit, searchedQuery);
    } else if (event.key === "Escape") {
      event.preventDefault();
      store().closePanel();
    }
  };

  const typing = query.trim() !== "" && query !== searchedQuery;
  const terms = termsOf(searchedQuery);

  return (
    <div className="search-panel" role="search" onKeyDown={onKeyDown}>
      <div className="search-head">
        <button type="button" className="search-back" aria-label="트리로 돌아가기" title="트리로 돌아가기 (Esc)" onClick={() => store().closePanel()}>
          <ArrowLeft size={15} aria-hidden />
        </button>
        <label className="search-input">
          <Search size={14} aria-hidden />
          <input
            ref={inputRef}
            type="text"
            aria-label="모든 노트에서 찾기"
            placeholder="모든 노트에서 찾기"
            spellCheck={false}
            value={query}
            onChange={(event) => store().setQuery(event.target.value)}
          />
        </label>
      </div>

      <div className="search-filter" role="radiogroup" aria-label="찾을 범위">
        <button type="button" role="radio" aria-checked={scope === "all"} onClick={() => store().setScope("all", "")}>
          전체
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={scope === "category"}
          disabled={category === null && scope !== "category"}
          title={category === null ? "트리에서 폴더를 고르면 그 안에서만 찾습니다" : undefined}
          onClick={() => category !== null && store().setScope("category", category.path)}
        >
          {category === null ? "현재 폴더" : `현재 폴더 (${category.title})`}
        </button>
      </div>
      <div className="search-filter" role="radiogroup" aria-label="찾을 곳">
        {FIELD_CHOICES.map((choice) => (
          <button key={choice.name} type="button" role="radio" aria-checked={field === choice.field} onClick={() => store().setField(choice.field)}>
            {choice.name}
          </button>
        ))}
      </div>

      <div className="search-results" ref={listRef} role="listbox" aria-label="검색 결과">
        {query.trim() === "" ? (
          <div className="search-help">
            <p>낱말 일부만 넣어도 찾습니다.</p>
            <p>"완전 일치"처럼 따옴표로 묶으면 이어진 문구만 찾습니다.</p>
          </div>
        ) : results.length === 0 && !typing ? (
          <p className="search-empty">‘{searchedQuery.trim()}’에 맞는 노트가 없습니다.</p>
        ) : (
          results.map((hit, index) => (
            <div
              key={`${hit.categoryPath}/${hit.fileName}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? "search-hit active" : "search-hit"}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                store().setActive(index);
                openHit(hit, searchedQuery);
              }}
            >
              <div className="search-hit-title">{marked(hit.title, terms)}</div>
              {hit.snippet !== null && <Highlighted snippet={hit.snippet} source={hit.snippetField === null ? undefined : SOURCE_NAMES[hit.snippetField]} />}
              {hit.categoryTitles !== "" && <p className="search-hit-path">{hit.categoryTitles}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
