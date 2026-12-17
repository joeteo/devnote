import { stat } from "node:fs/promises";
import { joinCategoryPath, NOTES_FOLDER, splitCategoryPath } from "@shared/vault-model/index.js";
import {
  CATEGORY_META_FILE,
  isNoteFileName,
  listCategoryChildren,
  noteFile,
  readCategoryMeta,
  readSettledFile,
  toLongPath,
  type VaultLayout,
} from "@main/vault/index.js";
import { documentProblem } from "@shared/schema/index.js";
import type { UnreadableNote } from "@shared/search/index.js";
import { extractNoteText } from "./note-text.js";
import { SearchIndex, type BrokenHeadingLink, type FileSignature, type IndexedNote, type LinkedNote, type SearchHit, type SearchOptions } from "./search-index.js";
import { parseSearchQuery } from "@shared/search/query.js";

export interface SearchService {
  /** 처음 맞추기(바뀐 파일만 다시 읽기)가 끝나면 풀린다. */
  readonly ready: Promise<void>;
  search(input: string, options?: SearchOptions): Promise<SearchHit[]>;
  backlinks(noteId: string): Promise<LinkedNote[]>;
  /** 그 노트의 제목 ID. 노트가 색인에 없으면 null */
  headingIds(noteId: string): Promise<string[] | null>;
  /** 가리키는 제목이 없는 제목 링크 */
  brokenHeadingLinks(): Promise<BrokenHeadingLink[]>;
  /** 저장 형식에 맞지 않는 노트들. 색인이 노트를 읽을 때 검사해 둔 것이다 */
  unreadable(): Promise<UnreadableNote[]>;
  /** 색인을 비우고 처음부터 다시 만든다(전체 재색인). */
  rebuild(): Promise<void>;
  /** 워처 없이 쓸 때(MCP) 검색 직전에 부른다. 바뀐 파일만 다시 읽는다 */
  refresh(): Promise<void>;
  /** Vault 에서 바뀐 경로(루트 기준). 모았다가 한 번에 반영한다. */
  notifyChanged(paths: readonly string[]): void;
  /** 색인이 바뀐 뒤 불린다. 열린 검색 결과와 백링크를 새로 그리는 데 쓴다. 등록 해제 함수를 돌려준다. */
  onUpdated(listener: () => void): () => void;
  close(): Promise<void>;
}

export interface SearchServiceOptions {
  /** 변경을 모으는 간격 */
  readonly batchDelayMs?: number;
  /** 색인 파일. 없으면 Vault 의 .devnote/search.sqlite */
  readonly file?: string;
}

const DEFAULT_BATCH_DELAY_MS = 120;
/** 전체 맞추기에서 한 번에 묶어 쓰는 노트 수 */
const WRITE_BATCH = 200;
const CATEGORY_SEPARATOR = " / ";

interface NoteLocation {
  readonly path: string;
  readonly categoryPath: string;
  readonly fileName: string;
}

/** Vault 의 노트를 색인과 맞춰 둔다. 모든 작업은 한 줄로 차례를 지켜 돈다. */
export function startSearchService(layout: VaultLayout, options: SearchServiceOptions = {}): SearchService {
  const index = SearchIndex.open(options.file ?? layout.searchIndex);
  const batchDelayMs = options.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  /** 카테고리 경로 → 표시명을 이은 것. 전체 맞추기마다 새로 만든다. */
  let categoryTitles = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();
  let pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  const updateListeners = new Set<() => void>();
  const announceUpdate = (): void => {
    for (const listener of updateListeners) listener();
  };

  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  }

  async function titlesOf(categoryPath: string): Promise<string> {
    const cached = categoryTitles.get(categoryPath);
    if (cached !== undefined) return cached;
    const segments = splitCategoryPath(categoryPath);
    const titles: string[] = [];
    for (let depth = 1; depth <= segments.length; depth += 1) {
      titles.push((await readCategoryMeta(layout, joinCategoryPath(segments.slice(0, depth)))).title);
    }
    const joined = titles.join(CATEGORY_SEPARATOR);
    categoryTitles.set(categoryPath, joined);
    return joined;
  }

  /** 노트 하나를 읽어 색인에 넣을 것을 만든다. 색인과 같으면 null, 파일이 없으면 "removed". */
  async function prepare(location: NoteLocation, signature?: FileSignature): Promise<IndexedNote | "removed" | null> {
    const file = toLongPath(noteFile(layout, location.categoryPath, location.fileName));
    let info;
    try {
      info = await stat(file);
    } catch {
      return "removed";
    }
    const titles = await titlesOf(location.categoryPath);
    if (signature !== undefined && signature.mtimeMs === info.mtimeMs && signature.size === info.size && signature.categoryTitles === titles) {
      return null;
    }
    const html = await readSettledFile(file);
    return { ...location, categoryTitles: titles, mtimeMs: info.mtimeMs, size: info.size, text: extractNoteText(html), problem: documentProblem(html) };
  }

  /** 읽기는 한꺼번에, 쓰기는 한 묶음으로. */
  async function indexNotes(notes: readonly NoteLocation[], known?: ReadonlyMap<string, FileSignature>): Promise<void> {
    const prepared = await Promise.all(notes.map(async (note) => ({ note, entry: await prepare(note, known?.get(note.path)) })));
    index.transaction(() => {
      for (const { note, entry } of prepared) {
        if (entry === "removed") index.remove(note.path);
        else if (entry !== null) index.upsert(entry);
      }
    });
  }

  async function listNotes(categoryPath: string, into: NoteLocation[]): Promise<void> {
    const children = await listCategoryChildren(layout, categoryPath);
    for (const fileName of children.notes) {
      into.push({ path: notePath(categoryPath, fileName), categoryPath, fileName });
    }
    for (const segment of children.categories) {
      await listNotes(joinCategoryPath([...splitCategoryPath(categoryPath), segment]), into);
    }
  }

  /** Vault 전체를 훑어 바뀐 노트만 다시 읽고, 없어진 노트를 뺀다. */
  async function syncAll(): Promise<void> {
    categoryTitles = new Map();
    const notes: NoteLocation[] = [];
    await listNotes("", notes);
    const known = index.signatures();
    const present = new Set(notes.map((note) => note.path));
    for (let start = 0; start < notes.length; start += WRITE_BATCH) {
      await indexNotes(notes.slice(start, start + WRITE_BATCH), known);
    }
    index.transaction(() => {
      for (const path of known.keys()) if (!present.has(path)) index.remove(path);
    });
  }

  async function applyChanges(paths: readonly string[]): Promise<void> {
    const inNotes = paths.filter((path) => path.startsWith(`${NOTES_FOLDER}/`));
    if (inNotes.length === 0) return;
    const notes = inNotes.map(locationOf);
    // 카테고리 이름·폴더가 바뀌었으면 아래 노트 전체의 카테고리 칸이 달라질 수 있다
    if (notes.some((note) => note === null)) {
      await syncAll();
      return;
    }
    await indexNotes(notes.filter((note): note is NoteLocation => note !== null));
  }

  function flush(): void {
    timer = null;
    const paths = [...pending];
    pending = new Set();
    void enqueue(() => applyChanges(paths)).then(announceUpdate, () => undefined);
  }

  const ready = enqueue(syncAll).then(announceUpdate);

  return {
    ready,

    // 읽기는 줄을 서지 않는다. SQLite 는 동기라 쓰기 묶음(transaction) 사이에만 끼어들고,
    // 다시 열 때 파일을 확인하는 몇 초 동안에도 지금 색인으로 바로 답한다
    search: async (input, searchOptions) => {
      const query = parseSearchQuery(input);
      return index.search(searchOptions?.field === undefined ? query : { ...query, field: searchOptions.field }, searchOptions);
    },

    backlinks: async (noteId) => index.backlinks(noteId),
    headingIds: async (noteId) => index.headingIds(noteId),
    brokenHeadingLinks: async () => index.brokenHeadingLinks(),

    // 색인에 적힌 이유는 색인을 만든 프로세스의 언어(MCP 는 영어)다. 지금 화면 언어로 다시 검사해 돌려준다
    unreadable: async () =>
      Promise.all(
        index.unreadable().map(async (note) => {
          try {
            const html = await readSettledFile(toLongPath(noteFile(layout, note.categoryPath, note.fileName)));
            return { ...note, reason: documentProblem(html) ?? note.reason };
          } catch {
            return note;
          }
        }),
      ),

    rebuild: () =>
      enqueue(async () => {
        index.clear();
        await syncAll();
      }).then(announceUpdate),

    refresh: () => enqueue(syncAll).then(announceUpdate),

    onUpdated(listener) {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },

    notifyChanged(paths) {
      if (closed) return;
      for (const path of paths) pending.add(path);
      if (timer === null) timer = setTimeout(flush, batchDelayMs);
    },

    async close() {
      closed = true;
      if (timer !== null) clearTimeout(timer);
      updateListeners.clear();
      await queue;
      index.close();
    },
  };
}

function notePath(categoryPath: string, fileName: string): string {
  return [NOTES_FOLDER, ...splitCategoryPath(categoryPath), fileName].join("/");
}

/** notes/…/x.html 이면 노트 위치, 카테고리 설명 파일이나 폴더면 null. */
function locationOf(path: string): NoteLocation | null {
  const segments = path.split("/").slice(1);
  const fileName = segments.pop() ?? "";
  if (!isNoteFileName(fileName)) return null;
  return { path, categoryPath: joinCategoryPath(segments), fileName };
}
