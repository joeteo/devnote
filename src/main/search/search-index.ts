import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "./sqlite.js";
import type { NoteText } from "./note-text.js";
import { usesTrigram, type SearchQuery, type SearchTerm } from "@shared/search/query.js";
import type { LinkedNote, SearchField, SearchHit, SearchLine, SearchOptions, SearchSnippet as Snippet, UnreadableNote } from "@shared/search/index.js";
import { searchText } from "./messages/index.js";

export type { LinkedNote, SearchField, SearchHit, SearchOptions };

/** 색인 형식이 바뀌면 올린다. 다르면 지우고 다시 만든다(색인은 파생물이다). */
const SCHEMA_VERSION = "3";

/** 색인 칸. 순서가 bm25 가중치 순서다. */
const COLUMNS: readonly SearchField[] = ["title", "category", "captions", "body", "code"];
/** 설계서 6.2절: 제목 10 · 카테고리 경로 6 · 캡션 5 · 본문 3 · 코드 1 */
const WEIGHTS: Readonly<Record<SearchField, number>> = { title: 10, category: 6, captions: 5, body: 3, code: 1 };
/** 찾은 줄을 보이는 순서. 제목은 결과에 따로 보이므로 뺀다. */
const LINE_FIELDS: readonly SearchField[] = ["body", "captions", "code", "category"];
/** 노트마다 보이는 찾은 줄 수 */
const LINES_PER_HIT = 5;

export interface IndexedNote {
  /** Vault 루트 기준 경로(notes/…/x.html). 색인의 열쇠다. */
  readonly path: string;
  readonly categoryPath: string;
  readonly fileName: string;
  /** 카테고리 표시명을 이은 것("개발환경 구축 / 심화"). */
  readonly categoryTitles: string;
  readonly mtimeMs: number;
  readonly size: number;
  readonly text: NoteText;
  /** 저장 형식에 맞지 않으면 그 이유. 맞으면 null */
  readonly problem: string | null;
}

export interface BrokenHeadingLink {
  readonly fromId: string;
  readonly text: string;
  readonly toId: string;
  readonly headingId: string;
}

export interface FileSignature {
  readonly mtimeMs: number;
  readonly size: number;
  readonly categoryTitles: string;
}


const DEFAULT_LIMIT = 50;

interface HitRow {
  readonly id: string | null;
  readonly title: string;
  readonly category_path: string;
  readonly file_name: string;
  readonly category: string;
  readonly captions: string;
  readonly body: string;
  readonly code: string;
}

/** 노트 검색 색인(SQLite FTS5 trigram). 한 Vault 에 하나. */
export class SearchIndex {
  private constructor(private readonly db: DatabaseSync) {}

  /** 파일을 열고, 없거나 형식이 다르거나 깨졌으면 새로 만든다. */
  static open(file: string): SearchIndex {
    mkdirSync(dirname(file), { recursive: true });
    try {
      return SearchIndex.connect(file);
    } catch {
      for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
      return SearchIndex.connect(file);
    }
  }

  /** 메모리 색인. 시험에 쓴다. */
  static inMemory(): SearchIndex {
    return SearchIndex.connect(":memory:");
  }

  private static connect(file: string): SearchIndex {
    const db = new DatabaseSync(file);
    try {
      // 앱과 MCP 서버가 같은 색인을 함께 쓴다. 다른 프로세스가 쓰는 동안은 잠깐 기다린다
      db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
      db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      const version = db.prepare("SELECT value FROM meta WHERE key = 'schema'").get() as { value: string } | undefined;
      if (version === undefined) SearchIndex.createSchema(db);
      else if (version.value !== SCHEMA_VERSION) throw new Error(searchText().indexFormatMismatch);
      return new SearchIndex(db);
    } catch (cause) {
      db.close();
      throw cause;
    }
  }

  private static createSchema(db: DatabaseSync): void {
    db.exec(`
      CREATE TABLE notes (
        rowid INTEGER PRIMARY KEY,
        path TEXT NOT NULL UNIQUE,
        id TEXT,
        category_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        title TEXT NOT NULL,
        category_titles TEXT NOT NULL,
        mtime REAL NOT NULL,
        size INTEGER NOT NULL,
        problem TEXT
      );
      CREATE INDEX notes_id ON notes (id);
      CREATE VIRTUAL TABLE note_text USING fts5(title, category, captions, body, code, tokenize = 'trigram');
      CREATE TABLE links (from_rowid INTEGER NOT NULL, to_id TEXT NOT NULL);
      CREATE INDEX links_to ON links (to_id);
      CREATE INDEX links_from ON links (from_rowid);
      CREATE TABLE headings (from_rowid INTEGER NOT NULL, heading_id TEXT NOT NULL);
      CREATE INDEX headings_from ON headings (from_rowid);
      CREATE TABLE heading_links (from_rowid INTEGER NOT NULL, to_id TEXT NOT NULL, heading_id TEXT NOT NULL, text TEXT NOT NULL);
      CREATE INDEX heading_links_from ON heading_links (from_rowid);
      INSERT INTO meta (key, value) VALUES ('schema', '${SCHEMA_VERSION}');
    `);
  }

  close(): void {
    this.db.close();
  }

  /** 여러 쓰기를 한 번에 묶는다. 전체 색인에서 수천 개를 넣을 때 빠르다. */
  transaction<T>(work: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (cause) {
      this.db.exec("ROLLBACK");
      throw cause;
    }
  }

  /** 색인된 파일의 크기·시각·카테고리 이름. 바뀐 파일만 다시 읽는 데 쓴다. */
  signatures(): Map<string, FileSignature> {
    const rows = this.db.prepare("SELECT path, mtime, size, category_titles FROM notes").all() as {
      path: string;
      mtime: number;
      size: number;
      category_titles: string;
    }[];
    return new Map(rows.map((row) => [row.path, { mtimeMs: row.mtime, size: row.size, categoryTitles: row.category_titles }]));
  }

  upsert(note: IndexedNote): void {
    this.remove(note.path);
    const result = this.db
      .prepare("INSERT INTO notes (path, id, category_path, file_name, title, category_titles, mtime, size, problem) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(note.path, note.text.id, note.categoryPath, note.fileName, note.text.title, note.categoryTitles, note.mtimeMs, note.size, note.problem);
    const rowid = Number(result.lastInsertRowid);
    this.db
      .prepare("INSERT INTO note_text (rowid, title, category, captions, body, code) VALUES (?, ?, ?, ?, ?, ?)")
      .run(rowid, note.text.title, note.categoryTitles, note.text.captions, note.text.body, note.text.code);
    const link = this.db.prepare("INSERT INTO links (from_rowid, to_id) VALUES (?, ?)");
    for (const target of note.text.links) link.run(rowid, target);
    const heading = this.db.prepare("INSERT INTO headings (from_rowid, heading_id) VALUES (?, ?)");
    for (const headingId of note.text.headingIds) heading.run(rowid, headingId);
    const headingLink = this.db.prepare("INSERT INTO heading_links (from_rowid, to_id, heading_id, text) VALUES (?, ?, ?, ?)");
    for (const target of note.text.headingLinks) headingLink.run(rowid, target.noteId, target.headingId, target.text);
  }

  remove(path: string): void {
    const row = this.db.prepare("SELECT rowid FROM notes WHERE path = ?").get(path) as { rowid: number } | undefined;
    if (row === undefined) return;
    this.db.prepare("DELETE FROM note_text WHERE rowid = ?").run(row.rowid);
    this.db.prepare("DELETE FROM links WHERE from_rowid = ?").run(row.rowid);
    this.db.prepare("DELETE FROM headings WHERE from_rowid = ?").run(row.rowid);
    this.db.prepare("DELETE FROM heading_links WHERE from_rowid = ?").run(row.rowid);
    this.db.prepare("DELETE FROM notes WHERE rowid = ?").run(row.rowid);
  }

  clear(): void {
    this.db.exec("DELETE FROM note_text; DELETE FROM links; DELETE FROM headings; DELETE FROM heading_links; DELETE FROM notes;");
  }

  get size(): number {
    return (this.db.prepare("SELECT count(*) AS n FROM notes").get() as { n: number }).n;
  }

  search(query: SearchQuery, options: SearchOptions = {}): SearchHit[] {
    if (query.terms.length === 0) return [];
    const columns: readonly SearchField[] = query.field === null ? COLUMNS : [query.field];
    const long = query.terms.filter(usesTrigram);
    const short = query.terms.filter((term) => !usesTrigram(term));

    const where: string[] = [];
    const params: (string | number)[] = [];
    if (long.length > 0) {
      where.push("note_text MATCH ?");
      params.push(matchExpression(long, query.field === null ? null : query.field));
    }
    for (const term of short) {
      where.push(`(${columns.map((column) => `instr(lower(t.${column}), ?) > 0`).join(" OR ")})`);
      for (let i = 0; i < columns.length; i += 1) params.push(term.text.toLowerCase());
    }
    const scope = options.scope ?? "";
    if (scope !== "") {
      where.push("(n.category_path = ? OR substr(n.category_path, 1, ?) = ?)");
      params.push(scope, scope.length + 1, `${scope}/`);
    }

    const order = long.length > 0 ? `ORDER BY bm25(note_text, ${COLUMNS.map((column) => WEIGHTS[column]).join(", ")})` : "";
    const limit = options.limit ?? DEFAULT_LIMIT;
    // LIKE 만 쓸 때는 순위를 아래에서 매기므로 넉넉히 가져온다
    const fetch = long.length > 0 ? limit : Math.max(limit * 4, 200);
    const rows = this.db
      .prepare(
        `SELECT n.id, n.title, n.category_path, n.file_name, t.category, t.captions, t.body, t.code
         FROM note_text t JOIN notes n ON n.rowid = t.rowid
         WHERE ${where.join(" AND ")} ${order} LIMIT ${fetch}`,
      )
      .all(...params) as unknown as HitRow[];

    const hits = rows.map((row) => toHit(row, query.terms, columns));
    if (long.length > 0) return hits;
    return hits
      .map((hit, position) => ({ hit, score: hit.fields.reduce((total, field) => total + WEIGHTS[field], 0), position }))
      .sort((a, b) => b.score - a.score || a.position - b.position)
      .slice(0, limit)
      .map((entry) => entry.hit);
  }

  /** 저장 형식에 맞지 않는 노트들. 폴더·제목 순 */
  unreadable(): UnreadableNote[] {
    return this.db
      .prepare(
        `SELECT id, title, category_path AS categoryPath, file_name AS fileName, problem AS reason
         FROM notes WHERE problem IS NOT NULL ORDER BY category_path, title`,
      )
      .all() as unknown as UnreadableNote[];
  }

  /** 그 노트에 있는 제목 ID. 노트가 색인에 없으면 null */
  headingIds(noteId: string): string[] | null {
    const note = this.db.prepare("SELECT rowid FROM notes WHERE id = ?").get(noteId) as { rowid: number } | undefined;
    if (note === undefined) return null;
    const rows = this.db.prepare("SELECT heading_id AS headingId FROM headings WHERE from_rowid = ?").all(note.rowid) as { headingId: string }[];
    return rows.map((row) => row.headingId);
  }

  /** 가리키는 노트는 있는데 그 제목이 없는 제목 링크(설계서 4.6절). 노트가 없는 링크는 뺀다 */
  brokenHeadingLinks(): BrokenHeadingLink[] {
    return this.db
      .prepare(
        `SELECT f.id AS fromId, hl.text AS text, hl.to_id AS toId, hl.heading_id AS headingId
         FROM heading_links hl
         JOIN notes f ON f.rowid = hl.from_rowid
         JOIN notes t ON t.id = hl.to_id
         WHERE f.id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM headings h WHERE h.from_rowid = t.rowid AND h.heading_id = hl.heading_id)
         ORDER BY f.category_path, f.title`,
      )
      .all() as unknown as BrokenHeadingLink[];
  }

  /** 이 노트를 가리키는 노트들. 자기 자신은 뺀다. */
  backlinks(noteId: string): LinkedNote[] {
    return this.db
      .prepare(
        `SELECT DISTINCT n.id, n.title, n.category_path AS categoryPath, n.file_name AS fileName
         FROM links l JOIN notes n ON n.rowid = l.from_rowid
         WHERE l.to_id = ? AND n.id IS NOT NULL AND n.id <> ?
         ORDER BY n.title`,
      )
      .all(noteId, noteId) as unknown as LinkedNote[];
  }
}

/** FTS5 문구로 감싼다. 따옴표는 두 번 쓴다. 칸을 정하면 그 칸에서만. */
function matchExpression(terms: readonly SearchTerm[], column: SearchField | null): string {
  return terms.map((term) => `${column === null ? "" : `${column} : `}"${term.text.replace(/"/g, '""')}"`).join(" AND ");
}

function toHit(row: HitRow, terms: readonly SearchTerm[], columns: readonly SearchField[]): SearchHit {
  const texts: Readonly<Record<SearchField, string>> = {
    title: row.title,
    category: row.category,
    captions: row.captions,
    body: row.body,
    code: row.code,
  };
  const needles = terms.map((term) => term.text.toLowerCase()).filter((needle) => needle !== "");
  const fields = columns.filter((column) => needles.some((needle) => texts[column].toLowerCase().includes(needle)));
  const lines: SearchLine[] = [];
  for (const field of LINE_FIELDS) {
    if (!fields.includes(field)) continue;
    for (const line of texts[field].split("\n")) {
      const snippet = snippetAround(line, needles);
      if (snippet !== null) lines.push({ field, snippet, text: line });
    }
  }
  return {
    id: row.id,
    title: row.title,
    categoryPath: row.category_path,
    fileName: row.file_name,
    categoryTitles: row.category,
    fields,
    lines: lines.slice(0, LINES_PER_HIT),
    moreLines: Math.max(0, lines.length - LINES_PER_HIT),
    lead: lines.length === 0 ? leadSnippet(row.body) : null,
  };
}

const BEFORE = 24;
const AFTER = 96;

/** 찾은 곳 앞뒤를 한 줄 안에서 잘라 보인다. */
export function snippetAround(text: string, needles: readonly string[]): Snippet | null {
  const lower = text.toLowerCase();
  const first = Math.min(...needles.map((needle) => lower.indexOf(needle)).filter((index) => index >= 0));
  if (!Number.isFinite(first)) return null;
  const lineStart = lower.lastIndexOf("\n", first - 1) + 1;
  const lineEndAt = lower.indexOf("\n", first);
  const lineEnd = lineEndAt < 0 ? text.length : lineEndAt;
  const start = Math.max(lineStart, first - BEFORE);
  const end = Math.min(lineEnd, first + AFTER);
  const slice = lower.slice(start, end);
  const ranges: [number, number][] = [];
  for (const needle of needles) {
    if (needle === "") continue;
    for (let at = slice.indexOf(needle); at >= 0; at = slice.indexOf(needle, at + needle.length)) ranges.push([at, at + needle.length]);
  }
  return { text: text.slice(start, end), ranges: mergeRanges(ranges), cutBefore: start > 0, cutAfter: end < text.length };
}

/** 제목에서만 찾았을 때. 본문 첫 줄을 보인다. */
function leadSnippet(body: string): Snippet | null {
  const line = body.split("\n", 1)[0] ?? "";
  if (line === "") return null;
  const end = Math.min(line.length, BEFORE + AFTER);
  return { text: line.slice(0, end), ranges: [], cutBefore: false, cutAfter: end < body.length };
}

function mergeRanges(ranges: [number, number][]): [number, number][] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}
