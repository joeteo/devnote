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

const FIELD_NAMES: Readonly<Record<SearchField, string>> = {
  title: "제목",
  category: "카테고리",
  captions: "캡션",
  body: "본문",
  code: "코드",
};

/** 찾을 곳 칩. null 은 모든 칸 */
const FIELD_CHOICES: readonly { readonly field: SearchFieldFilter | null; readonly name: string }[] = [
  { field: null, name: "모두" },
  { field: "title", name: "제목" },
  { field: "body", name: "본문" },
  { field: "code", name: "코드" },
  { field: "captions", name: "캡션" },
];

/** 지금 보고 있는 노트의 카테고리. 없으면 트리에서 고른 카테고리. */
function currentCategory(): { readonly path: string; readonly title: string } | null {
  const tree = useTreeStore.getState();
  const openId = useWorkspaceStore.getState().openNoteId;
  const note = openId === null ? null : findNoteById(tree.index, openId);
  const path = note?.categoryPath ?? (() => {
    const focus = tree.selection.focus === null ? undefined : tree.index.get(tree.selection.focus);
    return focus?.kind === "category" ? focus.path : null;
  })();
  if (path === null || path === "") return null;
  const trail = categoryTrail(tree.index, path);
  return { path, title: trail[trail.length - 1]?.title ?? path };
}

function openHit(hit: SearchHit): void {
  const tree = useTreeStore.getState();
  const node = tree.index.get(noteKey(hit.categoryPath, hit.fileName));
  const note = node?.kind === "note" ? node : hit.id === null ? null : findNoteById(tree.index, hit.id);
  if (note !== null) revealAndOpenNote(note);
}

function Highlighted({ snippet }: { readonly snippet: SearchSnippet }) {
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
      if (hit !== undefined) openHit(hit);
    } else if (event.key === "Escape") {
      event.preventDefault();
      store().closePanel();
    }
  };

  const typing = query.trim() !== "" && query !== searchedQuery;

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
        <span className="search-filter-label">범위</span>
        <button type="button" role="radio" aria-checked={scope === "all"} onClick={() => store().setScope("all", "")}>
          전체
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={scope === "category"}
          disabled={category === null && scope !== "category"}
          title={category === null ? "카테고리 안의 노트를 열면 고를 수 있습니다" : undefined}
          onClick={() => category !== null && store().setScope("category", category.path)}
        >
          {scope === "category" ? (categoryTrail(index, scopePath).at(-1)?.title ?? "현재 카테고리") : category?.title ?? "현재 카테고리"}
        </button>
      </div>
      <div className="search-filter" role="radiogroup" aria-label="찾을 곳">
        <span className="search-filter-label">찾을 곳</span>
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
            <p>
              <code>"빌드 오류"</code>처럼 따옴표로 묶으면 이어진 문구만 찾습니다.
            </p>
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
                openHit(hit);
              }}
            >
              <div className="search-hit-head">
                <span className="search-hit-title">{hit.title}</span>
                <span className="search-hit-fields">
                  {hit.fields.map((field) => (
                    <span key={field} className="search-field">
                      {FIELD_NAMES[field]}
                    </span>
                  ))}
                </span>
              </div>
              {hit.snippet !== null && <Highlighted snippet={hit.snippet} />}
              {hit.categoryTitles !== "" && <p className="search-hit-path">{hit.categoryTitles}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
