import { relative, sep } from "node:path";
import { toSafeSegment, joinCategoryPath, splitCategoryPath } from "@shared/vault-model/index.js";
import { ensureVaultStructure, type VaultConfig } from "./config.js";
import {
  ensureCategory,
  listCategoryChildren,
  readCategoryMeta,
  writeCategoryMeta,
} from "./category-store.js";
import {
  createHistory,
  ensureRepository,
  listCommits,
  type ChangeAuthor,
  type CommitRecord,
  type VaultHistory,
} from "./history.js";
import { categoryDirectory, layoutOf, noteFile, type VaultLayout } from "./layout.js";
import {
  createNote as createNoteFile,
  moveNote as moveNoteFile,
  readNoteHtml,
  readNoteRecord,
  renameNote as renameNoteFile,
  saveNoteHtml,
  trashNote as trashNoteFile,
  type CreateNoteOutcome,
  type NoteRecord,
  type SaveOutcome,
} from "./note-store.js";
import { buildTree, type TreeCategory } from "./tree.js";
import { watchVault, type VaultChange, type VaultWatcher } from "./watcher.js";

export interface VaultOptions {
  /** 시각 제공자. 테스트에서 고정값을 넣는다. */
  readonly now?: () => string;
  /** 자동 커밋 디바운스. */
  readonly commitDebounceMs?: number;
  /** false 면 파일 워처를 띄우지 않는다. 테스트와 MCP 단발 실행에 쓴다. */
  readonly watch?: boolean;
}

export type ExternalChangeListener = (changes: readonly VaultChange[]) => void;

export interface VaultSession {
  readonly layout: VaultLayout;
  readonly config: VaultConfig;

  tree(): Promise<TreeCategory>;
  readNote(categoryPath: string, fileName: string): Promise<string>;
  noteRecord(categoryPath: string, fileName: string): Promise<NoteRecord | null>;

  saveNote(
    categoryPath: string,
    fileName: string,
    html: string,
    author?: ChangeAuthor,
  ): Promise<SaveOutcome>;
  createNote(
    categoryPath: string,
    title: string,
    author?: ChangeAuthor,
  ): Promise<CreateNoteOutcome>;
  renameNote(
    categoryPath: string,
    fileName: string,
    title: string,
    author?: ChangeAuthor,
  ): Promise<SaveOutcome>;
  moveNote(
    fromCategoryPath: string,
    fileName: string,
    toCategoryPath: string,
    author?: ChangeAuthor,
  ): Promise<NoteRecord | null>;
  trashNote(
    categoryPath: string,
    fileName: string,
    author?: ChangeAuthor,
  ): Promise<void>;

  createCategory(parentPath: string, title: string): Promise<string>;
  renameCategory(categoryPath: string, title: string): Promise<void>;

  commits(limit?: number): Promise<readonly CommitRecord[]>;
  /** 등록을 해제하는 함수를 돌려준다. */
  onExternalChange(listener: ExternalChangeListener): () => void;

  flush(): Promise<void>;
  close(): Promise<void>;
}

/** Vault 루트 기준 상대 경로. git 과 워처가 쓰는 형식이다. */
function vaultPathOf(layout: VaultLayout, absolutePath: string): string {
  return relative(layout.root, absolutePath).split(sep).join("/");
}

export async function openVault(
  root: string,
  options: VaultOptions = {},
): Promise<VaultSession> {
  const now = options.now ?? (() => new Date().toISOString());
  const layout = layoutOf(root);

  const config = await ensureVaultStructure(layout, now());
  await ensureRepository(layout);

  const history: VaultHistory = createHistory(
    layout,
    undefined === options.commitDebounceMs ? {} : { debounceMs: options.commitDebounceMs },
  );

  const listeners = new Set<ExternalChangeListener>();
  const watcher: VaultWatcher | null =
    false === options.watch
      ? null
      : watchVault(layout, (changes) => {
          for (const listener of listeners) listener(changes);
        });

  // 초기 스캔이 끝나기 전의 변경은 감지되지 않는다. 열기를 여기서 기다린다.
  await watcher?.ready;

  /** 앱이 곧 쓸 파일을 워처에 알리고 git 에 기록할 경로로 돌려준다. */
  function claim(absolutePath: string): string {
    watcher?.suppress(absolutePath);
    return vaultPathOf(layout, absolutePath);
  }

  function record(summary: string, author: ChangeAuthor, paths: readonly string[]): void {
    history.record(summary, author, paths);
  }

  return {
    layout,
    config,

    tree: () => buildTree(layout),
    readNote: (categoryPath, fileName) => readNoteHtml(layout, categoryPath, fileName),
    noteRecord: (categoryPath, fileName) => readNoteRecord(layout, categoryPath, fileName),

    async saveNote(categoryPath, fileName, html, author = "user") {
      const path = claim(noteFile(layout, categoryPath, fileName));
      const outcome = await saveNoteHtml(layout, categoryPath, fileName, html, now());
      if (outcome.ok) record(outcome.record.title, author, [path]);
      return outcome;
    },

    async createNote(categoryPath, title, author = "user") {
      const result = await createNoteFile(layout, categoryPath, title, now());
      if (result.outcome.ok) {
        const path = claim(noteFile(layout, categoryPath, result.outcome.record.fileName));
        record(title, author, [path, claim(categoryDirectory(layout, categoryPath))]);
      }
      return result;
    },

    async renameNote(categoryPath, fileName, title, author = "user") {
      const before = claim(noteFile(layout, categoryPath, fileName));
      const outcome = await renameNoteFile(layout, categoryPath, fileName, title, now());
      if (outcome.ok) {
        const after = claim(noteFile(layout, categoryPath, outcome.record.fileName));
        record(title, author, before === after ? [after] : [before, after]);
      }
      return outcome;
    },

    async moveNote(fromCategoryPath, fileName, toCategoryPath, author = "user") {
      const before = claim(noteFile(layout, fromCategoryPath, fileName));
      const moved = await moveNoteFile(layout, fromCategoryPath, fileName, toCategoryPath);
      if (null !== moved) {
        const after = claim(noteFile(layout, toCategoryPath, moved.fileName));
        record(`${moved.title} 이동`, author, [before, after]);
      }
      return moved;
    },

    async trashNote(categoryPath, fileName, author = "user") {
      const path = claim(noteFile(layout, categoryPath, fileName));
      await trashNoteFile(layout, categoryPath, fileName, now());
      record(`${fileName} 삭제`, author, [path]);
    },

    async createCategory(parentPath, title) {
      const segment = await uniqueCategorySegment(layout, parentPath, title);
      const path = joinCategoryPath([...splitCategoryPath(parentPath), segment]);
      claim(categoryDirectory(layout, path));
      await ensureCategory(layout, path, title);
      return path;
    },

    async renameCategory(categoryPath, title) {
      const meta = await readCategoryMeta(layout, categoryPath);
      claim(categoryDirectory(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, title });
    },

    commits: (limit) => listCommits(layout, limit),

    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    flush: () => history.flush(),

    async close() {
      await history.close();
      listeners.clear();
      await watcher?.close();
    },
  };
}

/** 같은 부모 아래에서 겹치지 않는 폴더명을 만든다. */
async function uniqueCategorySegment(
  layout: VaultLayout,
  parentPath: string,
  title: string,
): Promise<string> {
  const base = toSafeSegment(title);
  const children = await listCategoryChildren(layout, parentPath);
  const taken = new Set(children.categories.map((name) => name.toLowerCase()));

  let candidate = base;
  let suffix = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}
