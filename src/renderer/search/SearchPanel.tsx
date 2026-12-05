import { ArrowLeft, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { SearchField, SearchFieldFilter, SearchHit, SearchLine, SearchSnippet } from "@shared/search.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { categoryTrail, findNoteById, folderOfIntro, noteKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { useSearchStore } from "./search-store.js";
import "./search.css";
import { shortcutLabel } from "../ui/shortcut-label.js";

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

/** 노트에서 칠할 말: 낱말이 여럿이면 이어 쓴 문구를 먼저(있으면 그것이 칠해진다), 그다음 낱말 하나하나 */
function needlesOf(query: string): readonly string[] {
  const terms = termsOf(query);
  return terms.length > 1 ? [terms.join(" "), ...terms] : terms;
}

/** 이 결과가 폴더 노트인가(트리에서 그 폴더의 폴더 노트로 지정되어 있다) */
function isFolderNote(hit: SearchHit): boolean {
  const index = useTreeStore.getState().index;
  const node = index.get(noteKey(hit.categoryPath, hit.fileName));
  return node?.kind === "note" && folderOfIntro(index, node) !== null;
}

/** 결과를 연다. line 을 주면 노트에서 그 줄로 간다(없으면 첫 결과). occurrence 는 같은 내용 줄 중 몇 번째인가 */
function openHit(hit: SearchHit, query: string, line: SearchLine | null, occurrence: number): void {
  const tree = useTreeStore.getState();
  const node = tree.index.get(noteKey(hit.categoryPath, hit.fileName));
  const note = node?.kind === "note" ? node : hit.id === null ? null : findNoteById(tree.index, hit.id);
  if (note !== null) revealAndOpenNote(note, { needles: needlesOf(query), line: line?.text ?? null, occurrence });
}

/** 결과 목록의 한 줄: 노트 머리 줄, 또는 그 노트에서 찾은 줄 */
interface ResultRow {
  readonly hit: SearchHit;
  readonly key: string;
  readonly line: SearchLine | null;
  /** 같은 노트 안에서 내용이 같은 앞선 줄 수 */
  readonly occurrence: number;
}

const keyOfHit = (hit: SearchHit): string => `${hit.categoryPath}/${hit.fileName}`;

/** 접힌 노트는 머리 줄만 */
function rowsOf(results: readonly SearchHit[], collapsed: ReadonlySet<string>): readonly ResultRow[] {
  return results.flatMap((hit) => {
    const key = keyOfHit(hit);
    const head: ResultRow = { hit, key, line: null, occurrence: 0 };
    if (collapsed.has(key)) return [head];
    return [head, ...hit.lines.map((line, index) => ({ hit, key, line, occurrence: hit.lines.slice(0, index).filter((other) => other.text === line.text).length }))];
  });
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

/** 왼쪽 패널의 검색 화면. Esc·뒤로 단추로 트리에 돌아간다. 결과는 VS Code 처럼 노트별로 묶고 접고 펼친다. */
export function SearchPanel() {
  const { query, scope, scopePath, field, results, searchedQuery, active, focusRequest } = useSearchStore();
  const store = useSearchStore.getState;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // 열린 노트·트리가 바뀌면 "현재 폴더" 칩을 다시 그린다
  useWorkspaceStore((state) => state.openNoteId);
  useTreeStore((state) => state.selection);
  useTreeStore((state) => state.index);
  const category = currentCategory();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequest]);

  useEffect(() => {
    const timer = window.setTimeout(() => void store().run(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, store]);

  // 새 검색어면 모두 펼친다
  useEffect(() => setCollapsed(new Set()), [searchedQuery]);

  // "현재 폴더" 는 트리에서 지금 고른 폴더를 따라간다. 고른 폴더가 없어지면 전체로 돌아간다
  useEffect(() => {
    if (scope !== "category") return;
    if (category === null) store().setScope("all", "");
    else if (category.path !== scopePath) store().setScope("category", category.path);
  }, [scope, scopePath, category?.path, store]);

  // 노트를 저장하거나 밖에서 바뀌면 결과를 새로 묻는다
  useEffect(() => window.devnote.search.onUpdated(() => void store().run()), [store]);

  const rows = rowsOf(results, collapsed);
  // 결과가 줄거나 접혀 고른 줄이 없어졌으면 첫 줄
  const current = active < rows.length ? active : 0;

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current, results]);

  const setOpen = (key: string, open: boolean): void => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const move = (delta: number): void => {
    if (rows.length === 0) return;
    store().setActive((current + delta + rows.length) % rows.length);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.nativeEvent.isComposing) return;
    const row = rows[current];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (row !== undefined) openHit(row.hit, searchedQuery, row.line, row.occurrence);
    } else if (event.key === "Escape") {
      event.preventDefault();
      store().closePanel();
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && row !== undefined && (event.target as HTMLElement).tagName !== "INPUT") {
      // 결과 목록에 초점이 있을 때만: ← 접고 머리 줄로, → 펼친다
      event.preventDefault();
      if (event.key === "ArrowLeft") {
        setOpen(row.key, false);
        store().setActive(rows.findIndex((other) => other.key === row.key && other.line === null));
      } else setOpen(row.key, true);
    }
  };

  const typing = query.trim() !== "" && query !== searchedQuery;
  const terms = termsOf(searchedQuery);
  const totalLines = results.reduce((sum, hit) => sum + hit.lines.length + hit.moreLines, 0);
  const allCollapsed = results.length > 0 && results.every((hit) => collapsed.has(keyOfHit(hit)));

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

      {results.length > 0 && (
        <div className="search-summary">
          <span>
            노트 {results.length}개 · {totalLines}곳
          </span>
          <button
            type="button"
            className="search-collapse-all"
            aria-label={allCollapsed ? "모두 펼치기" : "모두 접기"}
            title={allCollapsed ? "모두 펼치기" : "모두 접기"}
            onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(results.map(keyOfHit)))}
          >
            {allCollapsed ? <ChevronsUpDown size={14} aria-hidden /> : <ChevronsDownUp size={14} aria-hidden />}
          </button>
        </div>
      )}

      <div className="search-results" ref={listRef} role="listbox" aria-label="검색 결과" tabIndex={-1}>
        {query.trim() === "" ? (
          <div className="search-help">
            <p>낱말 일부만 넣어도 찾습니다.</p>
            <p>"완전 일치"처럼 따옴표로 묶으면 이어진 문구만 찾습니다.</p>
          </div>
        ) : results.length === 0 && !typing ? (
          <p className="search-empty">‘{searchedQuery.trim()}’에 맞는 노트가 없습니다.</p>
        ) : (
          results.map((hit) => {
            const key = keyOfHit(hit);
            const open = !collapsed.has(key);
            const count = hit.lines.length + hit.moreLines;
            // 폴더 노트는 제목이 곧 그 폴더 이름이다. 경로는 부모까지만 보이고 "폴더 노트" 라고 밝힌다
            const folderNote = isFolderNote(hit);
            const path = folderNote ? hit.categoryTitles.split(" / ").slice(0, -1).join(" / ") : hit.categoryTitles;
            const option = (row: ResultRow, content: ReactNode, className: string) => {
              const position = rows.indexOf(row);
              return (
                <div
                  key={row.line === null ? "head" : position}
                  role="option"
                  aria-selected={position === current}
                  className={position === current ? `${className} active` : className}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    store().setActive(position);
                    openHit(hit, searchedQuery, row.line, row.occurrence);
                  }}
                >
                  {content}
                </div>
              );
            };
            const ownRows = rows.filter((row) => row.key === key);
            const headRow = ownRows[0];
            if (headRow === undefined) return null;
            return (
              <div key={key} className="search-hit">
                {option(
                  headRow,
                  <>
                    <button
                      type="button"
                      className="search-toggle"
                      aria-label={open ? "접기" : "펼치기"}
                      aria-expanded={open}
                      disabled={count === 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpen(key, !open);
                      }}
                    >
                      {count === 0 ? null : open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                    </button>
                    <span className="search-hit-title">{marked(hit.title, terms)}</span>
                    {folderNote && <span className="search-folder-note">폴더 노트</span>}
                    {path !== "" && <span className="search-hit-path">{path}</span>}
                    {count > 0 && <span className="search-count">{count}</span>}
                  </>,
                  "search-hit-head",
                )}
                {open && hit.lead !== null && <div className="search-lead"><Highlighted snippet={hit.lead} source={undefined} /></div>}
                {ownRows.slice(1).map((row) =>
                  row.line === null ? null : option(row, <Highlighted snippet={row.line.snippet} source={SOURCE_NAMES[row.line.field]} />, "search-line"),
                )}
                {open && hit.moreLines > 0 && <p className="search-more">{hit.moreLines}곳 더 — 노트를 열어 {shortcutLabel("Ctrl+F")}로 모두 봅니다</p>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
