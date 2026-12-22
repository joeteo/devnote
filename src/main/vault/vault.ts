import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { readFile } from "node:fs/promises";
import { documentProblem, readDocumentMeta, withAiHidden, withHeadingId, withTitle } from "@shared/schema/index.js";
import { NOTES_FOLDER, createHeadingId, joinCategoryPath, placeInOrder, splitCategoryPath } from "@shared/vault-model/index.js";
import {
  COMPOSITE_FILE,
  assetFile,
  ORIGINAL_FILE,
  SCENE_FILE,
  copyScenePictures,
  countImageReferences,
  duplicateImage,
  importImage as importImageFiles,
  readScene,
  writeComposite,
  writeImageEdit,
  writeRestoredScene,
  type ImportedImage,
} from "./asset-store.js";
import { CANVAS_DEFAULT, parseScene, serializeScene, type Scene, type ScenePicture } from "@shared/scene/index.js";
import { whitePng } from "./blank-png.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { ensureVaultStructure, normalizeFavorites, writeVaultConfig, type VaultConfig } from "./config.js";
import { upgradeVaultFormat } from "./format-upgrade.js";
import { normalizeAppearance, type VaultAppearance } from "@shared/app-settings.js";
import {
  ensureCategory,
  entriesUnder,
  listCategoryChildren,
  moveCategory as moveCategoryFolder,
  readCategoryMeta,
  renameCategoryFolder,
  uniqueCategorySegment,
  writeCategoryMeta,
  type MoveCategoryOutcome,
} from "./category-store.js";
import { AiIgnoreSync } from "./ai-ignore.js";
import type { ChangeAuthor } from "./change-author.js";
import { trashUnusedAssets } from "./asset-cleanup.js";
import { createVersionStore, type NoteVersion, type VersionAuthor } from "./versions.js";
import { expiredTrash, listTrash, moveToTrash, rebaseTrashParents, removeFromTrash, takeFromTrash, trashedContentOf, trashEntry, type TrashEntry } from "./trash-store.js";
import { categoryDirectory, categoryMetaFile, isNoteFileName, layoutOf, noteFile, segmentOfNoteFileName, type VaultLayout } from "./layout.js";
import { reportPathLength, toLongPath, type PathLengthReport } from "./path-guard.js";
import {
  createNote as createNoteFile,
  copyNote as copyNoteFile,
  moveNote as moveNoteFile,
  readNoteHtml,
  readNoteRecord,
  renameNote as renameNoteFile,
  retargetNoteImages,
  saveNoteHtml,
  uniqueNoteFileName,
  type CreateNoteOutcome,
  type MoveNoteOutcome,
  type NoteRecord,
  type FileChangeHooks,
  type SaveOutcome,
} from "./note-store.js";
import type { TrashItem } from "./trash.js";
import { buildTree, indexNotesById, type TreeCategory } from "./tree.js";
import { watchVault, type VaultChange, type VaultWatcher } from "./watcher.js";
import { readSettledFile } from "./partial-write.js";
import { vaultText } from "./messages/index.js";
export type { ChangeAuthor } from "./change-author.js";

export interface VaultOptions {
  /** 시각 제공자. 테스트에서 고정값을 넣는다. */
  readonly now?: () => string;
  /** false 면 파일 워처를 띄우지 않는다. 테스트와 MCP 단발 실행에 쓴다. */
  readonly watch?: boolean;
  /** 바깥 변경을 모아 알리기까지의 간격. E2E 가 늦게 오는 알림을 만들 때만 준다 */
  readonly watchDelayMs?: number;
  /** 휴지통 보관 기간이 지난 것을 넘길 OS 휴지통. 앱만 넘긴다 */
  readonly trash?: TrashItem;
  /** 열 때 오래된 버전을 지우고 휴지통을 비운다. 앱만 켠다(MCP 는 짧게 여닫는다) */
  readonly housekeeping?: boolean;
}

export interface CreateCategoryOutcome {
  readonly path: string;
  readonly pathReport: PathLengthReport;
}

/** 휴지통에서 되살린 것과 그 자리 */
export type RestoredItem =
  | { readonly kind: "note"; readonly categoryPath: string; readonly fileName: string; readonly noteId: string; readonly movedToRoot: boolean }
  | { readonly kind: "folder"; readonly path: string; readonly movedToRoot: boolean };

/** 내 편집으로 버전을 남기는 최소 간격 */
const VERSION_GAP_MS = 10 * 60 * 1000;

/** 본문이 비었나(새로 만든 노트). 그런 상태는 버전으로 남기지 않는다 */
function isEmptyNote(html: string): boolean {
  return /<\/h1>\s*(?:<p><\/p>\s*)?<\/article>/.test(html);
}

/**
 * 그림 크기나 제목 ID 만 다른가. 이미지 편집이 끝난 뒤 노트에 새 크기를 적는 저장, 제목에 링크를 걸며 ID 를 붙인 저장이 그렇다.
 * 둘 다 고친 것으로 보지 않아 버전을 남기지 않는다
 */
function differsOnlyInUntrackedAttributes(before: string, after: string): boolean {
  const untracked = (html: string): string =>
    html
      .replace(/ data-updated="[^"]*"/, "")
      .replace(/(<img\b[^>]*?) width="\d+" height="\d+"/g, "$1")
      .replace(/(<h[234]\b[^>]*?) data-id="h_[0-9a-f]{12}"/g, "$1");
  return before !== after && untracked(before) === untracked(after);
}

/** 노트 파일의 자리 */
export interface NoteLocation {
  readonly categoryPath: string;
  readonly fileName: string;
}

export interface ImageEditOrigin {
  readonly author?: ChangeAuthor;
  /** 그림을 보이는 노트. 주면 이 편집을 그 노트의 버전 기록에 남긴다 */
  readonly note?: NoteLocation;
  /** 곧 노트도 저장한다(그림 크기·사본 ID). 고친 뒤 버전은 그 저장이 남긴다 */
  readonly noteSaveFollows?: boolean;
}

/** 버전 기록에 남은 그림 하나의 장면 */
export interface VersionScene {
  readonly imageId: ImageId;
  readonly scene: Scene;
}

/** 밖에서 바뀐 노트를 보기 전에 기다리는 시간. MCP 가 "AI" 버전을 남길 틈 */
const EXTERNAL_SETTLE_MS = 1500;

/** 편집기 저장의 결과. 파일이 편집기가 모르는 내용으로 바뀌었으면 쓰지 않고 지금 내용을 돌려준다(지워졌으면 null) */
export type EditedSaveOutcome = SaveOutcome | { readonly ok: false; readonly changedOnDisk: string | null };

export type ExternalChangeListener = (changes: readonly VaultChange[]) => void;

/** 바뀐 경로(Vault 루트 기준). 앱이 쓴 것과 밖에서 바뀐 것을 모두 알린다. 검색 색인이 쓴다. */
export type VaultChangeListener = (paths: readonly string[]) => void;

export interface VaultSession {
  readonly layout: VaultLayout;
  readonly config: VaultConfig;
  /** 본문 글꼴·크기. 바꾼 항목만 받아 vault.json 에 쓰고 전체를 돌려준다. */
  updateAppearance(patch: Partial<VaultAppearance>): Promise<VaultAppearance>;
  /** 즐겨찾기 목록을 통째로 바꿔 vault.json 에 쓰고 정리된 목록을 돌려준다. */
  updateFavorites(noteIds: readonly string[]): Promise<readonly string[]>;

  tree(): Promise<TreeCategory>;
  readNote(categoryPath: string, fileName: string): Promise<string>;
  noteRecord(categoryPath: string, fileName: string): Promise<NoteRecord | null>;

  saveNote(
    categoryPath: string,
    fileName: string,
    html: string,
    author?: ChangeAuthor,
  ): Promise<SaveOutcome>;
  /**
   * 편집기가 저장한다. 파일이 expected(편집기가 마지막으로 읽거나 쓴 내용)와도, 앱이 마지막으로 쓴 내용과도 다르면
   * 밖에서 바뀐 것을 편집기가 아직 모르는 것이다. 덮어쓰지 않고 돌려준다. 감시 알림이 늦어도 바깥 변경을 잃지 않는다
   */
  saveEditedNote(categoryPath: string, fileName: string, html: string, expected: string): Promise<EditedSaveOutcome>;
  /**
   * headingIndex 번째 제목(글자가 headingText)에 ID 를 주고 돌려준다. 이미 있으면 그 ID. 수정일·버전 기록은 그대로다(설계서 4.6절).
   * 제목이 바뀌었거나 저장 형식에 맞지 않는 노트에 새로 줘야 하면 null. preferredId 를 주면 노트 안에서 겹치지 않는 한 그것을 준다
   */
  assignHeadingId(categoryPath: string, fileName: string, headingIndex: number, headingText: string, preferredId?: string): Promise<string | null>;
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
  /** 앱 휴지통으로 옮긴다(설계서 7.3절) */
  trashNote(
    categoryPath: string,
    fileName: string,
    author?: ChangeAuthor,
  ): Promise<TrashEntry>;

  createCategory(parentPath: string, title: string): Promise<CreateCategoryOutcome>;
  /** 표시명과 폴더명을 함께 바꾼다. 폴더명을 바꾸지 못하면 표시명도 그대로 두고 던진다 */
  renameCategory(categoryPath: string, title: string): Promise<MoveCategoryOutcome>;
  moveCategory(
    categoryPath: string,
    toParentPath: string,
    author?: ChangeAuthor,
  ): Promise<MoveCategoryOutcome>;
  trashCategory(categoryPath: string, author?: ChangeAuthor): Promise<TrashEntry>;
  /** 폴더 노트를 만든다(제목은 폴더 이름). 이미 있으면 그것을 돌려준다 */
  createFolderNote(categoryPath: string, author?: ChangeAuthor): Promise<CreateNoteOutcome>;
  /** 폴더 노트를 휴지통으로 보내고 지정을 푼다. 휴지통에 넣은 항목(되살리면 다시 폴더 노트가 된다). 노트 파일이 없어 지정만 풀었으면 null */
  removeFolderNote(categoryPath: string, author?: ChangeAuthor): Promise<TrashEntry | null>;
  /** 폴더 안 보이는 순서를 정한다. order 는 폴더명·노트 파일명을 섞은 목록이다 */
  setChildOrder(categoryPath: string, order: readonly string[], author?: ChangeAuthor): Promise<void>;
  /** 폴더를 AI 에게 숨기거나 보인다. 안의 노트와 하위 폴더도 따른다 */
  setFolderAiHidden(categoryPath: string, hidden: boolean): Promise<void>;

  /** PNG 를 새 이미지 폴더에 넣는다. */
  importImage(png: Uint8Array, author?: ChangeAuthor): Promise<ImportedImage>;
  /** 빈 캔버스(흰 원본, 설계서 5.7)를 새 이미지 폴더에 만든다 */
  createCanvas(): Promise<ImportedImage>;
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
  saveImageEdit(imageId: ImageId, scene: Scene, compositePng: Uint8Array, pictures?: readonly ScenePicture[], origin?: ImageEditOrigin): Promise<void>;

  /** 노트의 버전 목록. 새것이 앞(설계서 7.1절) */
  versions(noteId: string): Promise<readonly NoteVersion[]>;
  /** 버전의 노트 파일 내용 */
  readVersion(noteId: string, versionId: string): Promise<string>;
  /** 버전이 담은 그림 장면. 장면을 남기지 않은 버전이면 빈 목록 */
  versionScenes(noteId: string, versionId: string): Promise<readonly VersionScene[]>;
  /** 버전의 장면 가운데 지금 그림과 다른 것. 되돌리기 전에 합성 그림을 그려 restoreVersion 에 넘긴다 */
  changedVersionScenes(noteId: string, versionId: string): Promise<readonly VersionScene[]>;
  /**
   * 지금 상태를 버전으로 남기고 그 버전의 본문과 이미지 편집으로 바꾼다. 제목과 AI 에게 숨김은 지금 것을 둔다.
   * 다른 노트도 쓰는 그림은 사본으로 떼어 되돌린다. composites 는 그림 ID → 되돌릴 장면의 합성 그림
   */
  restoreVersion(categoryPath: string, fileName: string, versionId: string, composites?: ReadonlyMap<string, Uint8Array>): Promise<SaveOutcome>;

  trashEntries(): Promise<readonly TrashEntry[]>;
  /** 원래 자리로 되살린다. 원래 폴더가 없으면 맨 위로 */
  restoreTrashEntry(id: string): Promise<RestoredItem>;
  /** 영구히 지운다 */
  deleteTrashEntry(id: string): Promise<void>;
  /** 등록을 해제하는 함수를 돌려준다. */
  onExternalChange(listener: ExternalChangeListener): () => void;
  /** 밖(MCP 등)에서 그림의 합성 결과를 바꿨을 때. 등록을 해제하는 함수를 돌려준다. */
  onExternalImageChange(listener: (imageIds: readonly string[]) => void): () => void;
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
  const layout = layoutOf(root);

  let config = await upgradeVaultFormat(layout, await ensureVaultStructure(layout, now()));
  // 예전 판이 남긴 git 기록. 버전 기록(설계서 7.1절)으로 바뀌어 쓰지 않는다
  await rm(toLongPath(join(layout.root, ".devnote", "history")), { recursive: true, force: true });

  const versions = createVersionStore(layout);
  /** 버전으로 아직 남기지 않은 사용자 편집. 노트 ID → 마지막으로 저장한 내용 */
  /** 이 세션이 마지막으로 쓴 노트 내용(이름 바꾸기·옮기기 포함). 밖에서 바뀐 것과 가른다 */
  const ownWrites = new Map<string, string>();
  /** 이 세션이 노트 파일에 마지막으로 쓴 내용. 절대 경로 → 내용. 앱이 옮기며 고쳐 쓴 파일을 바깥 변경으로 보지 않게 한다 */
  const lastWritten = new Map<string, string>();
  function rememberOwn(html: string): void {
    const noteId = readDocumentMeta(html)?.id;
    if (noteId !== undefined) ownWrites.set(noteId, html);
  }

  /** DevNote(앱·MCP)가 마지막으로 쓴 내용. 이 세션이 쓴 것이 먼저, 없으면 적어 둔 것 */
  async function ownContentOf(noteId: string): Promise<string | null> {
    return ownWrites.get(noteId) ?? (await versions.ownContent(noteId));
  }

  async function gapPassed(noteId: string): Promise<boolean> {
    const latest = await versions.latestAt(noteId);
    return latest === null || Date.now() - Date.parse(latest) >= VERSION_GAP_MS;
  }

  /** 다른 프로그램이 덮은 노트. 덮인 DevNote 의 내용이 버전에 없으면 먼저 살리고, 바뀐 상태를 "외부 프로그램" 으로 남긴다 */
  async function keepOverwritten(noteId: string, own: string | null, changed: string): Promise<void> {
    if (own !== null && own !== changed && !isEmptyNote(own) && !(await versions.isRecent(noteId, own))) await versions.snapshot(noteId, own, "user");
    if (!isEmptyNote(changed)) await versions.snapshot(noteId, changed, "external");
  }

  /** 고치기 전 상태를 남긴다. 다른 프로그램이 덮은 것이면 덮인 내용부터 살린다 */
  async function keepBeforeEdit(noteId: string, before: string, ownBefore: string | null, author: ChangeAuthor): Promise<void> {
    if (isEmptyNote(before) || (await versions.isLatest(noteId, before))) return;
    if (ownBefore !== null && ownBefore !== before) await keepOverwritten(noteId, ownBefore, before);
    else if (author !== "user" || (await gapPassed(noteId))) await versions.snapshot(noteId, before, "user");
  }

  /** 그 버전의 장면. 형식이 깨졌거나 이미지 폴더가 없는 그림은 빠진다 */
  async function scenesOfVersion(noteId: string, versionId: string): Promise<VersionScene[]> {
    return Object.entries(await versions.readScenes(noteId, versionId)).flatMap(([id, text]) => {
      const parsed = parseScene(text);
      const imageId = id as ImageId;
      return parsed.ok && existsSync(toLongPath(assetFile(layout, imageId, ORIGINAL_FILE))) ? [{ imageId, scene: parsed.scene }] : [];
    });
  }

  async function scenesToRestore(noteId: string, versionId: string): Promise<VersionScene[]> {
    const changed: VersionScene[] = [];
    for (const item of await scenesOfVersion(noteId, versionId)) {
      const current = await readScene(layout, item.imageId).catch(() => null);
      if (current === null || serializeScene(current) !== serializeScene(item.scene)) changed.push(item);
    }
    return changed;
  }

  /**
   * 저장 하나의 버전 처리(설계서 7.1절). 버전은 덮이기 전 상태를 남긴다(지금 상태는 노트 파일이다).
   * 내 편집은 마지막 버전에서 10분이 지났을 때만 고치기 전 상태를 남기고, AI 가 쓰면 고치기 전과 뒤를 바로 남긴다
   */
  async function keepSaveVersions(noteId: string, before: string | null, ownBefore: string | null, after: string, author: ChangeAuthor): Promise<void> {
    // 그림 크기만 바꾸는 저장은 이미지 편집의 끝이다. 고치기 전 상태는 그 편집이 남겼다. 제목 ID 만 붙인 저장은 글이 그대로다
    if (before !== null && before !== after && !differsOnlyInUntrackedAttributes(before, after)) await keepBeforeEdit(noteId, before, ownBefore, author);
    if (author === "ai") await versions.snapshot(noteId, after, "ai");
    await versions.markOwn(noteId, after);
  }

  /**
   * 밖(AI·다른 프로그램)에서 바뀐 노트. MCP 는 자기가 쓴 것을 곧바로 "AI" 버전으로 남기므로 조금 기다렸다가 보고, 이미 남았으면 건너뛴다
   */
  async function keepExternalVersions(changes: readonly VaultChange[]): Promise<void> {
    const notes = changes.filter((change) => change.kind !== "removed" && change.path.startsWith(`${NOTES_FOLDER}/`) && isNoteFileName(change.path.split("/").pop() ?? ""));
    if (notes.length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, EXTERNAL_SETTLE_MS));
    for (const change of notes) {
      let html: string;
      try {
        html = await readSettledFile(toLongPath(join(layout.root, change.path)));
      } catch {
        continue;
      }
      const noteId = readDocumentMeta(html)?.id;
      if (noteId === undefined || (await versions.isRecent(noteId, html))) continue;
      await keepOverwritten(noteId, await ownContentOf(noteId), html);
    }
  }

  const listeners = new Set<ExternalChangeListener>();
  const imageListeners = new Set<(imageIds: readonly string[]) => void>();
  const changeListeners = new Set<VaultChangeListener>();
  function announce(paths: readonly string[]): void {
    if (paths.length === 0) return;
    for (const listener of changeListeners) listener(paths);
  }
  const watcher: VaultWatcher | null =
    options.watch === false
      ? null
      : watchVault(
          layout,
          (changes) => {
            for (const listener of listeners) listener(changes);
            announce(changes.map((change) => change.path));
            void keepExternalVersions(changes).catch(() => undefined);
          },
          {
            ...(options.watchDelayMs === undefined ? {} : { batchDelayMs: options.watchDelayMs }),
            onImageChange: (imageIds) => {
              for (const listener of imageListeners) listener(imageIds);
            },
          },
        );

  // 초기 스캔이 끝나기 전의 변경은 감지되지 않는다. 열기를 여기서 기다린다.
  await watcher?.ready;

  /** 앱이 곧 쓸 파일을 워처에 알리고 git 에 기록할 경로로 돌려준다. */
  function claim(absolutePath: string): string {
    watcher?.suppress(absolutePath);
    return vaultPathOf(layout, absolutePath);
  }

  /** 앱이 쓸 그림 합성 결과를 워처에 알린다. 열린 노트가 같은 그림을 괜히 다시 읽지 않게 */
  const rememberComposite = (path: string, compositePng: Uint8Array): void => watcher?.rememberImageWrite(path, compositePng);

  /** 앱이 쓴 파일 내용을 워처에 알리고 git 에 기록할 경로로 돌려준다. */
  function remember(absolutePath: string, content: string): string {
    watcher?.rememberWrite(absolutePath, content);
    lastWritten.set(absolutePath, content);
    if (isNoteFileName(absolutePath.split(sep).pop() ?? "")) rememberOwn(content);
    return vaultPathOf(layout, absolutePath);
  }

  /** 앱이 파일을 건드리기 직전에 워처에 알린다(쓴 내용·지운 파일). 디스크가 느려도 자기 변경이 외부 변경으로 새지 않는다 */
  const ownFileChanges: FileChangeHooks = {
    beforeWrite: (target, html) => {
      watcher?.rememberWrite(target, html);
      lastWritten.set(target, html);
    },
    beforeRemove: (path) => watcher?.rememberRemoval(path),
  };

  const aiIgnore = new AiIgnoreSync(layout, ownFileChanges);

  /** before 는 쓰기 전 파일 내용이다. DevNote 가 마지막으로 쓴 것과 다르면 밖에서 바뀐 것이라 버전으로 남긴다 */
  async function writeNote(categoryPath: string, fileName: string, html: string, author: ChangeAuthor, before: string | null): Promise<SaveOutcome> {
    const beforeId = before === null ? undefined : readDocumentMeta(before)?.id;
    const ownBefore = beforeId === undefined ? null : await ownContentOf(beforeId);
    const outcome = await saveNoteHtml(layout, categoryPath, fileName, html, now(), ownFileChanges);
    if (outcome.ok) {
      announce([remember(noteFile(layout, categoryPath, fileName), outcome.html)]);
      await keepSaveVersions(outcome.record.id, before, ownBefore, outcome.html, author);
    }
    return outcome;
  }

  /** 제목과 파일명을 함께 바꾼다. 폴더 순서 목록의 이름도 따라 바꾼다 */
  async function renameNoteAt(categoryPath: string, fileName: string, title: string, author: ChangeAuthor): Promise<SaveOutcome> {
    const previous = noteFile(layout, categoryPath, fileName);
    const outcome = await renameNoteFile(layout, categoryPath, fileName, title, now(), ownFileChanges);
    if (outcome.ok) {
      const after = vaultPathOf(layout, noteFile(layout, categoryPath, outcome.record.fileName));
      const before = vaultPathOf(layout, previous);
      const orderFile = before === after ? null : await replaceInOrder(categoryPath, fileName, outcome.record.fileName);
      announce([...(before === after ? [after] : [before, after]), ...(orderFile === null ? [] : [orderFile])]);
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

  /** 새로 만든 항목을 폴더 맨 끝에 둔다. 지금 보이는 순서를 그대로 적어야 순서를 정한 적 없는 폴더에서도 끝에 간다. 바꾼 메타 경로를 돌려준다 */
  async function appendToOrder(categoryPath: string, name: string): Promise<string> {
    const children = await listCategoryChildren(layout, categoryPath);
    const visible = children.entries.map((entry) => entry.name);
    const meta = await readCategoryMeta(layout, categoryPath);
    const path = claim(categoryMetaFile(layout, categoryPath));
    await writeCategoryMeta(layout, categoryPath, { ...meta, order: placeInOrder(visible, [name], { side: "last" }) });
    return path;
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

  /** 노트를 앱 휴지통으로 옮긴다. 순서 목록에서 빼고 폴더 노트였으면 지정을 푼다(되살릴 때 돌려놓는다) */
  async function trashNoteAt(categoryPath: string, fileName: string, author: ChangeAuthor): Promise<TrashEntry> {
    const record = await readNoteRecord(layout, categoryPath, fileName);
    const file = noteFile(layout, categoryPath, fileName);
    const path = claim(file);
    const meta = await readCategoryMeta(layout, categoryPath);
    const orderAt = meta.order.indexOf(fileName);
    const wasIntro = record !== null && meta.intro === record.id;
    const aiHidden = readDocumentMeta(await readNoteHtml(layout, categoryPath, fileName))?.aiHidden === true || (await isHiddenFolder(categoryPath));
    const entry = await moveToTrash(layout, file, {
      kind: "note",
      title: record?.title ?? segmentOfNoteFileName(fileName),
      parentPath: categoryPath,
      name: fileName,
      orderIndex: orderAt < 0 ? null : orderAt,
      wasIntro,
      deletedAt: now(),
      author,
      noteIds: record === null ? [] : [record.id],
      ...(aiHidden ? { aiHidden: true as const } : {}),
    });
    const paths = [path];
    if (orderAt >= 0 || wasIntro) {
      paths.push(claim(categoryMetaFile(layout, categoryPath)));
      await writeCategoryMeta(layout, categoryPath, { ...meta, order: meta.order.filter((name) => name !== fileName), intro: wasIntro ? null : meta.intro });
    }
    announce(paths);
    return entry;
  }

  /** 폴더 아래 노트들의 ID 와, AI 에게 숨긴 노트나 폴더(자기 포함)가 있는지 */
  async function contentsUnder(categoryPath: string): Promise<{ readonly noteIds: readonly string[]; readonly hasAiHidden: boolean }> {
    const { files, directories } = await entriesUnder(categoryDirectory(layout, categoryPath));
    const noteIds: string[] = [];
    let hasAiHidden = false;
    for (const file of files) {
      if (!isNoteFileName(file.split(sep).pop() ?? "")) continue;
      const meta = readDocumentMeta(await readFile(toLongPath(file), "utf8").catch(() => ""));
      if (meta === null) continue;
      noteIds.push(meta.id);
      if (meta.aiHidden) hasAiHidden = true;
    }
    for (const directory of directories) {
      if ((await readCategoryMeta(layout, joinCategoryPath(relative(layout.notes, directory).split(sep)))).aiHidden) hasAiHidden = true;
    }
    return { noteIds, hasAiHidden };
  }

  /** 이 폴더나 위 폴더가 AI 에게 숨겨졌는가 */
  async function isHiddenFolder(categoryPath: string): Promise<boolean> {
    const segments = splitCategoryPath(categoryPath);
    const metas = await Promise.all(segments.map((_, index) => readCategoryMeta(layout, joinCategoryPath(segments.slice(0, index + 1)))));
    return metas.some((meta) => meta.aiHidden);
  }

  // vault.json 쓰기는 하나씩. 정리 작업과 화면의 쓰기가 겹쳐도 마지막 설정이 남는다
  let configWrite: Promise<void> = Promise.resolve();
  function saveConfig(next: VaultConfig): Promise<void> {
    config = next;
    const write = configWrite.then(async () => {
      remember(layout.configFile, await writeVaultConfig(layout, config));
    });
    configWrite = write.catch(() => undefined);
    return write;
  }

  /** 보관 기간이 지난 휴지통 항목을 OS 휴지통으로 넘기고, 오래된 버전을 지우고, 어디서도 가리키지 않는 이미지 폴더를 OS 휴지통으로 넘긴다 */
  async function housekeep(): Promise<void> {
    const trashItem = options.trash;
    if (trashItem !== undefined) {
      // 하나가 실패해도(긴 경로 등) 나머지는 정리한다. 실패한 것은 다음에 열 때 다시 해 본다
      for (const entry of await expiredTrash(layout)) {
        try {
          await trashItem(trashedContentOf(layout, entry));
          await removeFromTrash(layout, entry.id);
        } catch {
          continue;
        }
      }
    }
    const keep = new Set<string>([...indexNotesById(await buildTree(layout)).keys(), ...(await listTrash(layout)).flatMap((entry) => entry.noteIds)]);
    await versions.prune(keep);
    const favorites = config.favorites.filter((id) => keep.has(id));
    if (favorites.length !== config.favorites.length) await saveConfig({ ...config, favorites });
    if (trashItem !== undefined) await trashUnusedAssets(layout, versions, trashItem, new Date(now()));
  }
  if (options.housekeeping === true) void housekeep().catch(() => undefined);

  return {
    layout,
    get config() {
      return config;
    },

    async updateAppearance(patch) {
      await saveConfig({ ...config, appearance: normalizeAppearance({ ...config.appearance, ...patch }) });
      return config.appearance;
    },

    async updateFavorites(noteIds) {
      await saveConfig({ ...config, favorites: normalizeFavorites(noteIds) });
      return config.favorites;
    },

    async tree() {
      const root = await buildTree(layout);
      // 이름 바꾸기·옮기기·되살리기·바깥 변경 모두 트리를 다시 읽으므로 여기서 한 번에 맞춘다
      await aiIgnore.sync(root);
      return root;
    },
    readNote: (categoryPath, fileName) => readNoteHtml(layout, categoryPath, fileName),
    noteRecord: (categoryPath, fileName) => readNoteRecord(layout, categoryPath, fileName),

    async saveNote(categoryPath, fileName, html, author = "user") {
      const before = await readNoteHtml(layout, categoryPath, fileName).catch(() => null);
      return writeNote(categoryPath, fileName, html, author, before);
    },

    async saveEditedNote(categoryPath, fileName, html, expected) {
      const before = await readNoteHtml(layout, categoryPath, fileName).catch(() => null);
      if (before !== expected && before !== lastWritten.get(noteFile(layout, categoryPath, fileName))) return { ok: false, changedOnDisk: before };
      return writeNote(categoryPath, fileName, html, "user", before);
    },

    async assignHeadingId(categoryPath, fileName, headingIndex, headingText, preferredId) {
      const before = await readNoteHtml(layout, categoryPath, fileName);
      let preferred = preferredId;
      const create = (): string => {
        const id = preferred ?? createHeadingId();
        preferred = undefined;
        return id;
      };
      const outcome = withHeadingId(before, headingIndex, headingText, create);
      if (!outcome.ok) return null;
      if (outcome.html === null) return outcome.id;
      if (documentProblem(before) !== null) return null;
      const file = noteFile(layout, categoryPath, fileName);
      ownFileChanges.beforeWrite?.(file, outcome.html);
      await writeFile(toLongPath(file), outcome.html, "utf8");
      announce([remember(file, outcome.html)]);
      const noteId = readDocumentMeta(outcome.html)?.id;
      if (noteId !== undefined) await versions.markOwn(noteId, outcome.html);
      return outcome.id;
    },

    async createNote(categoryPath, title, author = "user") {
      const result = await createNoteFile(layout, categoryPath, title, now());
      if (result.outcome.ok) {
        const file = noteFile(layout, categoryPath, result.outcome.record.fileName);
        const orderFile = await appendToOrder(categoryPath, result.outcome.record.fileName);
        announce([remember(file, result.outcome.html), claim(categoryDirectory(layout, categoryPath)), orderFile]);
      }
      return result;
    },

    async copyNote(fromCategoryPath, fileName, toCategoryPath, author = "user") {
      const result = await copyNoteFile(layout, fromCategoryPath, fileName, toCategoryPath, now());
      if (result.outcome.ok) {
        const file = noteFile(layout, toCategoryPath, result.outcome.record.fileName);
        // 새 노트처럼 폴더 맨 아래에 둔다. 순서 목록에 없으면 이름순 자리(원본 옆)에 끼어든다
        const orderFile = await appendToOrder(toCategoryPath, result.outcome.record.fileName);
        announce([remember(file, result.outcome.html), orderFile]);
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
      announce([before, after, ...(orderFile === null ? [] : [orderFile])]);
      return moved;
    },

    trashNote: (categoryPath, fileName, author = "user") => trashNoteAt(categoryPath, fileName, author),

    async createCategory(parentPath, title) {
      const segment = await uniqueCategorySegment(layout, parentPath, title);
      const path = joinCategoryPath([...splitCategoryPath(parentPath), segment]);
      claim(categoryDirectory(layout, path));
      claim(categoryMetaFile(layout, path));
      await ensureCategory(layout, path, title);
      announce([await appendToOrder(parentPath, segment)]);
      return { path, pathReport: reportPathLength(categoryMetaFile(layout, path)) };
    },

    async moveCategory(categoryPath, toParentPath, author = "user") {
      const before = await claimTree(categoryDirectory(layout, categoryPath));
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
      announce([...before, ...after, ...(orderFile === null ? [] : [orderFile])]);
      return moved;
    },

    async trashCategory(categoryPath, author = "user") {
      const segments = splitCategoryPath(categoryPath);
      if (segments.length === 0) throw new Error(vaultText().cannotTrashRoot);
      const directory = categoryDirectory(layout, categoryPath);
      const { noteIds, hasAiHidden } = await contentsUnder(categoryPath);
      const aiHidden = hasAiHidden || (await isHiddenFolder(categoryPath));
      const before = await claimTree(directory);
      const { title } = await readCategoryMeta(layout, categoryPath);
      const parentPath = joinCategoryPath(segments.slice(0, -1));
      const name = segments[segments.length - 1] ?? "";
      const parentMeta = await readCategoryMeta(layout, parentPath);
      const orderAt = parentMeta.order.indexOf(name);
      const entry = await moveToTrash(layout, directory, {
        kind: "folder",
        title,
        parentPath,
        name,
        orderIndex: orderAt < 0 ? null : orderAt,
        wasIntro: false,
        deletedAt: now(),
        author,
        noteIds,
        ...(aiHidden ? { aiHidden: true as const } : {}),
      });
      const paths = [...before];
      if (orderAt >= 0) {
        paths.push(claim(categoryMetaFile(layout, parentPath)));
        await writeCategoryMeta(layout, parentPath, { ...parentMeta, order: parentMeta.order.filter((item) => item !== name) });
      }
      announce(paths);
      return entry;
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
      announce([remember(noteFile(layout, categoryPath, created.fileName), result.outcome.html), metaPath]);
      return result;
    },

    async removeFolderNote(categoryPath, author = "user") {
      const existing = await folderNoteOf(categoryPath);
      // 폴더 노트를 휴지통으로 보내면 지정도 풀린다. 되살리면 다시 폴더 노트가 된다
      if (existing !== null) return trashNoteAt(categoryPath, existing.fileName, author);
      const meta = await readCategoryMeta(layout, categoryPath);
      if (meta.intro === null) return null;
      const path = claim(categoryMetaFile(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, intro: null });
      announce([path]);
      return null;
    },

    async setChildOrder(categoryPath, order, author = "user") {
      const meta = await readCategoryMeta(layout, categoryPath);
      const path = claim(categoryMetaFile(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, order: [...new Set(order)] });
      announce([path]);
    },

    async setFolderAiHidden(categoryPath, hidden) {
      if (splitCategoryPath(categoryPath).length === 0) throw new Error(vaultText().cannotHideRoot);
      const meta = await readCategoryMeta(layout, categoryPath);
      if (meta.aiHidden === hidden) return;
      const path = claim(categoryMetaFile(layout, categoryPath));
      await writeCategoryMeta(layout, categoryPath, { ...meta, aiHidden: hidden });
      announce([path]);
    },

    async renameCategory(categoryPath, title) {
      const segments = splitCategoryPath(categoryPath);
      if (segments.length === 0) throw new Error(vaultText().cannotRenameRoot);
      const before = await claimTree(categoryDirectory(layout, categoryPath));
      const renamed = await renameCategoryFolder(layout, categoryPath, title);
      const paths = [...before];
      if (renamed.path !== categoryPath) {
        paths.push(...(await claimTree(categoryDirectory(layout, renamed.path))));
        const orderFile = await replaceInOrder(joinCategoryPath(segments.slice(0, -1)), segments[segments.length - 1] ?? "", splitCategoryPath(renamed.path).at(-1) ?? "");
        if (orderFile !== null) paths.push(orderFile);
        await rebaseTrashParents(layout, categoryPath, renamed.path);
      }
      const meta = await readCategoryMeta(layout, renamed.path);
      paths.push(claim(categoryMetaFile(layout, renamed.path)));
      await writeCategoryMeta(layout, renamed.path, { ...meta, title });
      announce(paths);
      // 폴더 노트의 제목은 폴더 이름과 한 몸이다
      const intro = await folderNoteOf(renamed.path);
      if (intro !== null && intro.title !== title) await renameNoteAt(renamed.path, intro.fileName, title, "user");
      return renamed;
    },

    async createCanvas() {
      const imported = await importImageFiles(layout, whitePng(CANVAS_DEFAULT.w, CANVAS_DEFAULT.h), rememberComposite, true);
      const tracked = imported.files.filter((path) => !path.endsWith(COMPOSITE_FILE));
      announce(tracked.map((path) => vaultPathOf(layout, path)));
      return imported;
    },

    async importImage(png, author = "user") {
      const imported = await importImageFiles(layout, png, rememberComposite);
      // 합성 결과는 캐시라 기록하지 않는다(기록 폴더의 info/exclude).
      const tracked = imported.files.filter((path) => !path.endsWith(COMPOSITE_FILE));
      announce(tracked.map((path) => vaultPathOf(layout, path)));
      return imported;
    },

    async beginImageEdit(imageId, note, referencesInNote) {
      const others = await countImageReferences(layout, imageId, noteFile(layout, note.categoryPath, note.fileName));
      if (referencesInNote + others <= 1) return { imageId, scene: await readScene(layout, imageId) };
      const copy = await duplicateImage(layout, imageId, rememberComposite);
      const tracked = copy.files.filter((path) => !path.endsWith(COMPOSITE_FILE));
      announce(tracked.map((path) => vaultPathOf(layout, path)));
      return { imageId: copy.imageId, scene: await readScene(layout, copy.imageId) };
    },

    readScene: (imageId) => readScene(layout, imageId),

    restoreComposite: (imageId, compositePng) => {
      rememberComposite(assetFile(layout, imageId, COMPOSITE_FILE), compositePng);
      return writeComposite(layout, imageId, compositePng);
    },

    async saveImageEdit(imageId, scene, compositePng, pictures = [], { author = "user", note, noteSaveFollows = false } = {}) {
      const checked = parseScene(serializeScene(scene));
      if (!checked.ok) throw new Error(vaultText().invalidScene(checked.reason));
      const html = note === undefined ? null : await readNoteHtml(layout, note.categoryPath, note.fileName).catch(() => null);
      const noteId = html === null ? undefined : readDocumentMeta(html)?.id;
      if (html !== null && noteId !== undefined) {
        await keepBeforeEdit(noteId, html, await ownContentOf(noteId), author);
        rememberOwn(html);
      }
      // 앱이 쓴 합성 결과는 밖에서 바뀐 그림이 아니다(워처가 다시 읽으라고 알리지 않게)
      rememberComposite(assetFile(layout, imageId, COMPOSITE_FILE), compositePng);
      const [sceneFile] = await writeImageEdit(layout, imageId, checked.scene, compositePng, pictures);
      if (sceneFile !== undefined) announce([vaultPathOf(layout, sceneFile)]);
      if (author === "ai" && !noteSaveFollows && html !== null && noteId !== undefined) await versions.snapshot(noteId, html, "ai");
    },

    versions: (noteId) => versions.list(noteId),
    readVersion: (noteId, versionId) => versions.read(noteId, versionId),

    versionScenes: scenesOfVersion,
    changedVersionScenes: scenesToRestore,

    async restoreVersion(categoryPath, fileName, versionId, composites = new Map()) {
      const current = await readNoteHtml(layout, categoryPath, fileName);
      const meta = readDocumentMeta(current);
      if (meta === null) throw new Error(vaultText().noteUnreadable);
      if (!(await versions.isLatest(meta.id, current))) await versions.snapshot(meta.id, current, "user");
      let html = await versions.read(meta.id, versionId);
      const replaced: { readonly imageId: ImageId; readonly scene: Scene; readonly composite: Uint8Array | null }[] = [];
      for (const { imageId, scene } of await scenesToRestore(meta.id, versionId)) {
        const composite = composites.get(imageId) ?? null;
        if ((await countImageReferences(layout, imageId, noteFile(layout, categoryPath, fileName))) === 0) {
          replaced.push({ imageId, scene, composite });
          continue;
        }
        const copy = await duplicateImage(layout, imageId, rememberComposite);
        await copyScenePictures(layout, imageId, copy.imageId, scene);
        html = html.replaceAll(`data-img="${imageId}"`, `data-img="${copy.imageId}"`);
        replaced.push({ imageId: copy.imageId, scene, composite });
      }
      const titled = withTitle(html, meta.title);
      if (!titled.ok) throw new Error(vaultText().versionUnreadable);
      const restored = withAiHidden(titled.html, meta.aiHidden);
      if (!restored.ok) throw new Error(vaultText().versionUnreadable);
      const outcome = await saveNoteHtml(layout, categoryPath, fileName, restored.html, now(), ownFileChanges);
      if (outcome.ok) {
        for (const { imageId, scene, composite } of replaced) {
          if (composite !== null) rememberComposite(assetFile(layout, imageId, COMPOSITE_FILE), composite);
          await writeRestoredScene(layout, imageId, scene, composite);
        }
        announce([remember(noteFile(layout, categoryPath, fileName), outcome.html), ...replaced.map(({ imageId }) => vaultPathOf(layout, assetFile(layout, imageId, SCENE_FILE)))]);
        await versions.snapshot(meta.id, outcome.html, "restore");
        await versions.markOwn(meta.id, outcome.html);
      }
      return outcome;
    },

    trashEntries: () => listTrash(layout),

    async restoreTrashEntry(id) {
      const entry = await trashEntry(layout, id);
      const parentExists = entry.parentPath === "" || existsSync(toLongPath(categoryDirectory(layout, entry.parentPath)));
      const parentPath = parentExists ? entry.parentPath : "";
      const movedToRoot = !parentExists;
      const paths: string[] = [];
      let name: string;
      let restored: RestoredItem;
      if (entry.kind === "note") {
        name = existsSync(toLongPath(noteFile(layout, parentPath, entry.name))) ? await uniqueNoteFileName(layout, parentPath, segmentOfNoteFileName(entry.name)) : entry.name;
        const target = noteFile(layout, parentPath, name);
        paths.push(claim(target));
        await takeFromTrash(layout, entry, target);
        // 다른 깊이의 폴더로 돌아가면 이미지 상대 경로가 달라진다
        if (movedToRoot) await retargetImages(parentPath, name);
        restored = { kind: "note", categoryPath: parentPath, fileName: name, noteId: entry.noteIds[0] ?? "", movedToRoot };
      } else {
        const exists = existsSync(toLongPath(categoryDirectory(layout, joinCategoryPath([...splitCategoryPath(parentPath), entry.name]))));
        name = exists ? await uniqueCategorySegment(layout, parentPath, entry.name) : entry.name;
        const path = joinCategoryPath([...splitCategoryPath(parentPath), name]);
        const target = categoryDirectory(layout, path);
        const source = trashedContentOf(layout, entry);
        const { files, directories } = await entriesUnder(source);
        claim(target);
        for (const directory of directories) claim(join(target, relative(source, directory)));
        for (const file of files) paths.push(claim(join(target, relative(source, file))));
        await takeFromTrash(layout, entry, target);
        if (movedToRoot) {
          for (const file of files) {
            const segments = relative(source, file).split(sep);
            const fileName = segments.pop() ?? "";
            if (isNoteFileName(fileName)) await retargetImages(joinCategoryPath([...splitCategoryPath(path), ...segments]), fileName);
          }
        }
        restored = { kind: "folder", path, movedToRoot };
      }
      // 원래 순서 자리와 폴더 노트 지정을 되살린다
      const meta = await readCategoryMeta(layout, parentPath);
      const order =
        !movedToRoot && entry.orderIndex !== null && !meta.order.includes(name)
          ? [...meta.order.slice(0, entry.orderIndex), name, ...meta.order.slice(entry.orderIndex)]
          : meta.order;
      const intro = !movedToRoot && entry.wasIntro && meta.intro === null ? (entry.noteIds[0] ?? null) : meta.intro;
      if (order !== meta.order || intro !== meta.intro) {
        paths.push(claim(categoryMetaFile(layout, parentPath)));
        await writeCategoryMeta(layout, parentPath, { ...meta, order, intro });
      }
      announce(paths);
      return restored;
    },

    deleteTrashEntry: (id) => removeFromTrash(layout, id),

    onExternalChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    onExternalImageChange(listener) {
      imageListeners.add(listener);
      return () => imageListeners.delete(listener);
    },

    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },

    // 이름 바꾸기·옮기기로 쓴 내용도 "DevNote 가 쓴 것" 으로 적어 둔다(다음 세션이 밖에서 바뀐 것과 가른다)
    async flush() {
      for (const [noteId, html] of ownWrites) await versions.markOwn(noteId, html).catch(() => undefined);
    },

    async close() {
      for (const [noteId, html] of ownWrites) await versions.markOwn(noteId, html).catch(() => undefined);
      listeners.clear();
      changeListeners.clear();
      await watcher?.close();
    },
  };
}

