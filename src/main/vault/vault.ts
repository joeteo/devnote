import { relative, sep } from "node:path";
import { NOTES_FOLDER, joinCategoryPath, splitCategoryPath } from "@shared/vault-model/index.js";
import {
  COMPOSITE_FILE,
  countImageReferences,
  duplicateImage,
  importImage as importImageFiles,
  readScene,
  writeComposite,
  writeImageEdit,
  type ImportedImage,
} from "./asset-store.js";
import { parseScene, serializeScene, type Scene } from "@shared/scene/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { ensureVaultStructure, writeVaultConfig, type VaultConfig } from "./config.js";
import { normalizeAppearance, type VaultAppearance } from "@shared/app-settings.js";
import {
  ensureCategory,
  entriesUnder,
  listCategoryChildren,
  moveCategory as moveCategoryFolder,
  readCategoryMeta,
  trashCategory as trashCategoryFolder,
  uniqueCategorySegment,
  writeCategoryMeta,
  type MoveCategoryOutcome,
} from "./category-store.js";
import {
  createHistory,
  ensureRepository,
  listCommits,
  type ChangeAuthor,
  type CommitRecord,
  type VaultHistory,
} from "./history.js";
import { categoryDirectory, categoryMetaFile, isNoteFileName, layoutOf, noteFile, type VaultLayout } from "./layout.js";
import { reportPathLength, type PathLengthReport } from "./path-guard.js";
import {
  createNote as createNoteFile,
  copyNote as copyNoteFile,
  moveNote as moveNoteFile,
  readNoteHtml,
  readNoteRecord,
  renameNote as renameNoteFile,
  retargetNoteImages,
  saveNoteHtml,
  trashNote as trashNoteFile,
  type CreateNoteOutcome,
  type MoveNoteOutcome,
  type NoteRecord,
  type SaveOutcome,
} from "./note-store.js";
import { refuseTrash, type TrashItem } from "./trash.js";
import { buildTree, type TreeCategory } from "./tree.js";
import { watchVault, type VaultChange, type VaultWatcher } from "./watcher.js";

export interface VaultOptions {
  /** 시각 제공자. 테스트에서 고정값을 넣는다. */
  readonly now?: () => string;
  /** 자동 커밋 디바운스. */
  readonly commitDebounceMs?: number;
  /** false 면 파일 워처를 띄우지 않는다. 테스트와 MCP 단발 실행에 쓴다. */
  readonly watch?: boolean;
  /** 지운 노트·카테고리를 보낼 곳. 앱은 Windows 휴지통을 넘긴다. 없으면 지우기를 거부한다. */
  readonly trash?: TrashItem;
}

export interface CreateCategoryOutcome {
  readonly path: string;
  readonly pathReport: PathLengthReport;
}

export type ExternalChangeListener = (changes: readonly VaultChange[]) => void;

/** 바뀐 경로(Vault 루트 기준). 앱이 쓴 것과 밖에서 바뀐 것을 모두 알린다. 검색 색인이 쓴다. */
export type VaultChangeListener = (paths: readonly string[]) => void;

export interface VaultSession {
  readonly layout: VaultLayout;
  readonly config: VaultConfig;
  /** 본문 글꼴·크기. 바꾼 항목만 받아 vault.json 에 쓰고 전체를 돌려준다. */
  updateAppearance(patch: Partial<VaultAppearance>): Promise<VaultAppearance>;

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
  /** 노트를 toCategoryPath 에 복사한다. 같은 카테고리면 제목에 "(사본)" */
  copyNote(fromCategoryPath: string, fileName: string, toCategoryPath: string, author?: ChangeAuthor): Promise<CreateNoteOutcome>;
  moveNote(
    fromCategoryPath: string,
    fileName: string,
    toCategoryPath: string,
    author?: ChangeAuthor,
  ): Promise<MoveNoteOutcome>;
  trashNote(
    categoryPath: string,
    fileName: string,
    author?: ChangeAuthor,
  ): Promise<void>;

  createCategory(parentPath: string, title: string): Promise<CreateCategoryOutcome>;
  renameCategory(categoryPath: string, title: string): Promise<void>;
  moveCategory(
    categoryPath: string,
    toParentPath: string,
    author?: ChangeAuthor,
  ): Promise<MoveCategoryOutcome>;
  trashCategory(categoryPath: string, author?: ChangeAuthor): Promise<void>;
  /** 폴더 노트를 만든다(제목은 폴더 이름). 이미 있으면 그것을 돌려준다 */
  createFolderNote(categoryPath: string, author?: ChangeAuthor): Promise<CreateNoteOutcome>;
  /** 폴더 노트를 휴지통으로 보내고 지정을 푼다 */
  removeFolderNote(categoryPath: string, author?: ChangeAuthor): Promise<void>;
  /** 폴더 안 보이는 순서를 정한다. order 는 폴더명·노트 파일명을 섞은 목록이다 */
  setChildOrder(categoryPath: string, order: readonly string[], author?: ChangeAuthor): Promise<void>;

  /** PNG 를 새 이미지 폴더에 넣는다. */
  importImage(png: Uint8Array, author?: ChangeAuthor): Promise<ImportedImage>;
  /**
   * 이미지 편집을 시작한다. 이 노트 안(referencesInNote)과 다른 노트를 합쳐 이 이미지를 가리키는 블록이
   * 둘 이상이면 폴더를 새 ID 로 복사해 그 사본을 편집한다. 표시는 이미지마다 따로다.
   */
  beginImageEdit(
    imageId: ImageId,
    note: { readonly categoryPath: string; readonly fileName: string },
    referencesInNote: number,
  ): Promise<{ readonly imageId: ImageId; readonly scene: Scene }>;
  /** 합성 결과를 다시 만들 때 쓴다. 장면을 읽기만 한다. */
  readScene(imageId: ImageId): Promise<Scene>;
  /** 지워진 합성 결과를 되살린다. 캐시라 기록하지 않는다. */
  restoreComposite(imageId: ImageId, compositePng: Uint8Array): Promise<void>;
  /** 편집 결과를 쓴다. 장면이 형식에 맞지 않으면 거부한다. */
  saveImageEdit(imageId: ImageId, scene: Scene, compositePng: Uint8Array, author?: ChangeAuthor): Promise<void>;

  commits(limit?: number): Promise<readonly CommitRecord[]>;
  /** 등록을 해제하는 함수를 돌려준다. */
  onExternalChange(listener: ExternalChangeListener): () => void;
  /** 앱이 쓴 것까지 포함한 모든 변경. 등록을 해제하는 함수를 돌려준다. */
  onChange(listener: VaultChangeListener): () => void;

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
  const trash = options.trash ?? refuseTrash;
  const layout = layoutOf(root);

  let config = await ensureVaultStructure(layout, now());
  await ensureRepository(layout);

  const history: VaultHistory = createHistory(
    layout,
    options.commitDebounceMs === undefined ? {} : { debounceMs: options.commitDebounceMs },
  );

  const listeners = new Set<ExternalChangeListener>();
  const changeListeners = new Set<VaultChangeListener>();
  function announce(paths: readonly string[]): void {
    if (paths.length === 0) return;
    for (const listener of changeListeners) listener(paths);
  }
  const watcher: VaultWatcher | null =
    options.watch === false
      ? null
      : watchVault(layout, (changes) => {
          for (const listener of listeners) listener(changes);
          announce(changes.map((change) => change.path));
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
    announce(paths);
  }

  /** 앱이 쓴 파일 내용을 워처에 알리고 git 에 기록할 경로로 돌려준다. */
  function remember(absolutePath: string, content: string): string {
    watcher?.rememberWrite(absolutePath, content);
    return vaultPathOf(layout, absolutePath);
  }

  /** 제목과 파일명을 함께 바꾼다. 폴더 순서 목록의 이름도 따라 바꾼다 */
  async function renameNoteAt(categoryPath: string, fileName: string, title: string, author: ChangeAuthor): Promise<SaveOutcome> {
    const previous = noteFile(layout, categoryPath, fileName);
    const outcome = await renameNoteFile(layout, categoryPath, fileName, title, now());
    if (outcome.ok) {
      const after = remember(noteFile(layout, categoryPath, outcome.record.fileName), outcome.html);
      const before = vaultPathOf(layout, previous);
      // 파일명이 바뀌었으면 옛 파일은 지워졌다. 그 삭제 이벤트만 잠깐 무시한다.
      if (before !== after) claim(previous);
      const orderFile = before === after ? null : await replaceInOrder(categoryPath, fileName, outcome.record.fileName);
      record(title, author, [...(before === after ? [after] : [before, after]), ...(orderFile === null ? [] : [orderFile])]);
    }
    return outcome;
  }

  /** 그 폴더의 폴더 노트 파일. 지정이 없거나 그 노트가 폴더 안에 없으면 null */
  async function folderNoteOf(categoryPath: string): Promise<NoteRecord | null> {
    const meta = await readCategoryMeta(layout, categoryPath);
    if (meta.intro === null) return null;
    const { notes } = await listCategoryChildren(layout, categoryPath);
    for (const fileName of notes) {
      const record = await readNoteRecord(layout, categoryPath, fileName);
      if (record?.id === meta.intro) return record;
    }
    return null;
  }

  /** 폴더 메타의 순서 목록에서 이름을 바꾸거나(newName) 뺀다(null). 목록에 없으면 그대로 둔다. 바꾼 메타 경로를 돌려준다 */
  async function replaceInOrder(categoryPath: string, oldName: string, newName: string | null): Promise<string | null> {
    const meta = await readCategoryMeta(layout, categoryPath);
    if (!meta.order.includes(oldName)) return null;
    const order = newName === null ? meta.order.filter((name) => name !== oldName) : meta.order.map((name) => (name === oldName ? newName : name));
    const file = categoryMetaFile(layout, categoryPath);
    const path = claim(file);
    await writeCategoryMeta(layout, categoryPath, { ...meta, order });
    return path;
  }

  /** 옮긴 노트의 이미지 src 를 고쳐 쓰고, 그 쓰기를 워처에 알린다. */
  async function retargetImages(categoryPath: string, fileName: string): Promise<void> {
    const html = await retargetNoteImages(layout, categoryPath, fileName);
    if (html !== null) remember(noteFile(layout, categoryPath, fileName), html);
  }

  /** 폴더 아래 전부를 워처에 알리고, git 에 기록할 파일 경로를 돌려준다. */
  async function claimTree(directory: string): Promise<readonly string[]> {
    const { files, directories } = await entriesUnder(directory);
    for (const path of directories) claim(path);
    return files.map(claim);
  }

  return {
    layout,
    get config() {
      return config;
    },

    async updateAppearance(patch) {
      config = { ...config, appearance: normalizeAppearance({ ...config.appearance, ...patch }) };
      remember(layout.configFile, await writeVaultConfig(layout, config));
      return config.appearance;
    },

    tree: () => buildTree(layout),
    readNote: (categoryPath, fileName) => readNoteHtml(layout, categoryPath, fileName),
    noteRecord: (categoryPath, fileName) => readNoteRecord(layout, categoryPath, fileName),

    async saveNote(categoryPath, fileName, html, author = "user") {
      const file = noteFile(layout, categoryPath, fileName);
      const outcome = await saveNoteHtml(layout, categoryPath, fileName, html, now());
      if (outcome.ok) record(outcome.record.title, author, [remember(file, outcome.html)]);
      return outcome;
    },

    async createNote(categoryPath, title, author = "user") {
      const result = await createNoteFile(layout, categoryPath, title, now());
      if (result.outcome.ok) {
        const file = noteFile(layout, categoryPath, result.outcome.record.fileName);
        record(title, author, [remember(file, result.outcome.html), claim(categoryDirectory(layout, categoryPath))]);
      }
      return result;
    },

    async copyNote(fromCategoryPath, fileName, toCategoryPath, author = "user") {
      const result = await copyNoteFile(layout, fromCategoryPath, fileName, toCategoryPath, now());
      if (result.outcome.ok) {
        const file = noteFile(layout, toCategoryPath, result.outcome.record.fileName);
        record(result.outcome.record.title, author, [remember(file, result.outcome.html)]);
      }
      return result;
    },

    renameNote: (categoryPath, fileName, title, author = "user") => renameNoteAt(categoryPath, fileName, title, author),

    async moveNote(fromCategoryPath, fileName, toCategoryPath, author = "user") {
      const before = claim(noteFile(layout, fromCategoryPath, fileName));
      const moved = await moveNoteFile(layout, fromCategoryPath, fileName, toCategoryPath);
      const after = claim(noteFile(layout, toCategoryPath, moved.fileName));
      await retargetImages(toCategoryPath, moved.fileName);
      const orderFile = fromCategoryPath === toCategoryPath ? null : await replaceInOrder(fromCategoryPath, fileName, null);
      record(`${moved.record?.title ?? moved.fileName} 이동`, author, [before, after, ...(orderFile === null ? [] : [orderFile])]);
      return moved;
    },

    async trashNote(categoryPath, fileName, author = "user") {
      const path = claim(noteFile(layout, categoryPath, fileName));
      await trashNoteFile(layout, categoryPath, fileName, trash);
      record(`${fileName} 삭제`, author, [path]);
    },

    async createCategory(parentPath, title) {
      const segment = await uniqueCategorySegment(layout, parentPath, title);
      const path = joinCategoryPath([...splitCategoryPath(parentPath), segment]);
      claim(categoryDirectory(layout, path));
      claim(categoryMetaFile(layout, path));
      await ensureCategory(layout, path, title);
      return { path, pathReport: reportPathLength(categoryMetaFile(layout, path)) };
    },

    async moveCategory(categoryPath, toParentPath, author = "user") {
      // 대기 중인 자동 커밋이 폴더 안 파일을 읽는 중이면 Windows 가 폴더 이동을 막는다. 먼저 끝낸다.
      await history.flush();
      const before = await claimTree(categoryDirectory(layout, categoryPath));
      const { title } = await readCategoryMeta(layout, categoryPath);
      const moved = await moveCategoryFolder(layout, categoryPath, toParentPath);
      if (moved.path === categoryPath) return moved;
      const after = await claimTree(categoryDirectory(layout, moved.path));
      for (const path of after) {
        const segments = path.split("/");
        const fileName = segments.pop() ?? "";
        if (segments[0] !== NOTES_FOLDER || !isNoteFileName(fileName)) continue;
        await retargetImages(joinCategoryPath(segments.slice(1)), fileName);
      }
      const segments = splitCategoryPath(categoryPath);
      const orderFile = await replaceInOrder(joinCategoryPath(segments.slice(0, -1)), segments[segments.length - 1] ?? "", null);
      record(`${title} 이동`, author, [...before, ...after, ...(orderFile === null ? [] : [orderFile])]);
      return moved;
    },

    async trashCategory(categoryPath, author = "user") {
      await history.flush();
      const before = await claimTree(categoryDirectory(layout, categoryPath));
      const { title } = await readCategoryMeta(layout, categoryPath);
      await trashCategoryFolder(layout, categoryPath, trash);
      record(`${title} 삭제`, author, before);
    },

    async createFolderNote(categoryPath, author = "user") {
      const existing = await folderNoteOf(categoryPath);
      const meta = await readCategoryMeta(layout, categoryPath);
      if (existing !== null) {
        const html = await readNoteHtml(layout, categoryPath, existing.fileName);
        return { outcome: { ok: true, record: existing, html }, pathReport: reportPathLength(noteFile(layout, categoryPath, existing.fileName)) };
      }
      const result = await createNoteFile(layout, categoryPath, meta.title, now());
      if (!result.outcome.ok) return result;
      const created = result.outcome.record;
      const metaPath = claim(categoryMetaFile(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, intro: created.id });
      record(`${meta.title} 폴더 노트`, author, [remember(noteFile(layout, categoryPath, created.fileName), result.outcome.html), metaPath]);
      return result;
    },

    async removeFolderNote(categoryPath, author = "user") {
      const existing = await folderNoteOf(categoryPath);
      const meta = await readCategoryMeta(layout, categoryPath);
      const paths: string[] = [];
      if (existing !== null) {
        paths.push(claim(noteFile(layout, categoryPath, existing.fileName)));
        await trashNoteFile(layout, categoryPath, existing.fileName, trash);
      }
      paths.push(claim(categoryMetaFile(layout, categoryPath)));
      await writeCategoryMeta(layout, categoryPath, { ...meta, intro: null, order: meta.order.filter((name) => name !== existing?.fileName) });
      record(`${meta.title} 폴더 노트 지우기`, author, paths);
    },

    async setChildOrder(categoryPath, order, author = "user") {
      const meta = await readCategoryMeta(layout, categoryPath);
      const path = claim(categoryMetaFile(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, order: [...new Set(order)] });
      record("순서 바꾸기", author, [path]);
    },

    async renameCategory(categoryPath, title) {
      const meta = await readCategoryMeta(layout, categoryPath);
      claim(categoryDirectory(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, title });
      announce([vaultPathOf(layout, categoryMetaFile(layout, categoryPath))]);
      // 폴더 노트의 제목은 폴더 이름과 한 몸이다
      const intro = await folderNoteOf(categoryPath);
      if (intro !== null && intro.title !== title) await renameNoteAt(categoryPath, intro.fileName, title, "user");
    },

    async importImage(png, author = "user") {
      const imported = await importImageFiles(layout, png);
      // 합성 결과는 캐시라 기록하지 않는다(기록 폴더의 info/exclude).
      const tracked = imported.files.filter((path) => !path.endsWith(COMPOSITE_FILE));
      record("이미지 추가", author, tracked.map((path) => vaultPathOf(layout, path)));
      return imported;
    },

    async beginImageEdit(imageId, note, referencesInNote) {
      const others = await countImageReferences(layout, imageId, noteFile(layout, note.categoryPath, note.fileName));
      if (referencesInNote + others <= 1) return { imageId, scene: await readScene(layout, imageId) };
      const copy = await duplicateImage(layout, imageId);
      const tracked = copy.files.filter((path) => !path.endsWith(COMPOSITE_FILE));
      record("이미지 복사", "user", tracked.map((path) => vaultPathOf(layout, path)));
      return { imageId: copy.imageId, scene: await readScene(layout, copy.imageId) };
    },

    readScene: (imageId) => readScene(layout, imageId),

    restoreComposite: (imageId, compositePng) => writeComposite(layout, imageId, compositePng),

    async saveImageEdit(imageId, scene, compositePng, author = "user") {
      const checked = parseScene(serializeScene(scene));
      if (!checked.ok) throw new Error(`장면이 형식에 맞지 않는다: ${checked.reason}`);
      const [sceneFile] = await writeImageEdit(layout, imageId, checked.scene, compositePng);
      if (sceneFile !== undefined) record("이미지 편집", author, [vaultPathOf(layout, sceneFile)]);
    },

    commits: (limit) => listCommits(layout, limit),

    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },

    flush: () => history.flush(),

    async close() {
      await history.close();
      listeners.clear();
      changeListeners.clear();
      await watcher?.close();
    },
  };
}

