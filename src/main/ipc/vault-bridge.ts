import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { relative, isAbsolute } from "node:path";
import { ipcMain, shell, type BrowserWindow } from "electron";
import { PICTURE_ID_PATTERN, type Scene, type ScenePicture } from "@shared/scene/index.js";
import type { VaultAppearance } from "@shared/app-settings.js";
import { IMAGE_ID_PATTERN } from "@shared/schema/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import {
  VAULT_CHANNEL,
  VAULT_EVENT,
  type ChangeAuthor,
  type NoteVersionSummary,
  type RestoredTrashItem,
  type TrashEntrySummary,
  type CreateCategoryReply,
  type CreateNoteReply,
  type EditedNoteSaveReply,
  type ImageCopySource,
  type ImportImageReply,
  type MoveCategoryReply,
  type MoveNoteReply,
  type NoteSummary,
  type SaveNoteReply,
  type SaveReply,
  type TreeCategoryNode,
  type TreeNode,
  type VaultInfo,
} from "@shared/ipc/contract.js";
import { assetFile, categoryDirectory, COMPOSITE_FILE, noteFile, ORIGINAL_FILE, toLongPath } from "@main/vault/index.js";
import type {
  NoteLocation,
  NoteRecord,
  TrashEntry,
  TreeCategory,
  TreeEntry,
  VaultSession,
} from "@main/vault/index.js";
import { ipcText } from "./messages/index.js";
import { writePngToClipboard } from "./clipboard-bridge.js";
import { broadcastSettingsChanged } from "@main/settings-window.js";

/** renderer 가 보낸 그림들. ID 가 파일 이름에 쓸 수 없는 형식이면 거부한다 */
function picturesOf(value: readonly ScenePicture[]): ScenePicture[] {
  if (!Array.isArray(value)) return [];
  return value.map((picture) => {
    if (typeof picture?.id !== "string" || !PICTURE_ID_PATTERN.test(picture.id) || !(picture.png instanceof Uint8Array)) throw new Error(ipcText().notImageId(String(picture?.id)));
    return { id: picture.id, png: picture.png };
  });
}

/** renderer 가 보낸 이미지 ID. 형식이 틀리면 경로로 쓰기 전에 거부한다. */
function imageIdOf(value: string): ImageId {
  if (!IMAGE_ID_PATTERN.test(value)) throw new Error(ipcText().notImageId(value));
  return value as ImageId;
}

function toTrashSummary(entry: TrashEntry): TrashEntrySummary {
  return {
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    parentPath: entry.parentPath,
    deletedAt: entry.deletedAt,
    author: entry.author,
    noteCount: entry.noteIds.length,
  };
}

function toNoteSummary(record: NoteRecord): NoteSummary {
  return {
    id: record.id,
    title: record.title,
    categoryPath: record.categoryPath,
    fileName: record.fileName,
    updated: record.updated,
  };
}

function toTreeNode(entry: TreeEntry): TreeNode {
  if (entry.kind === "note") {
    return {
      kind: "note",
      id: entry.id,
      title: entry.title,
      categoryPath: entry.categoryPath,
      fileName: entry.fileName,
      created: entry.created,
      updated: entry.updated,
      ...(entry.page === undefined ? {} : { page: entry.page }),
      ...(entry.pageView === undefined ? {} : { pageView: entry.pageView }),
      ...(entry.aiHidden === undefined ? {} : { aiHidden: entry.aiHidden }),
    };
  }
  return toTreeCategoryNode(entry);
}

function toTreeCategoryNode(category: TreeCategory): TreeCategoryNode {
  return {
    kind: "category",
    path: category.path,
    title: category.title,
    depth: category.depth,
    noteCount: category.noteCount,
    introNoteId: category.introNoteId,
    ...(category.aiHidden === undefined ? {} : { aiHidden: category.aiHidden }),
    children: category.children.map(toTreeNode),
  };
}

/**
 * VaultSession 을 IPC 로 노출한다.
 * 도메인 타입을 계약 타입으로 바꾸는 일도 여기서 끝낸다.
 * renderer 는 main 의 타입을 알지 못한다.
 */
export function registerVaultBridge(
  vault: VaultSession,
  windowOf: () => BrowserWindow | null,
): () => void {
  const handle = <Args extends unknown[], Result>(
    channel: string,
    handler: (...args: Args) => Promise<Result> | Result,
  ): void => {
    ipcMain.handle(channel, async (_event, ...args) => handler(...(args as Args)));
  };

  handle(VAULT_CHANNEL.info, (): VaultInfo => ({
    root: vault.layout.root,
    schemaVersion: vault.config.schemaVersion,
    createdAt: vault.config.createdAt,
  }));

  handle(VAULT_CHANNEL.tree, async (): Promise<TreeCategoryNode> =>
    toTreeCategoryNode(await vault.tree()),
  );

  handle(VAULT_CHANNEL.readNote, (categoryPath: string, fileName: string) =>
    vault.readNote(categoryPath, fileName),
  );

  // 경로는 main 이 Vault 안에서 만든다. 노트 폴더 밖이나 없는 것은 열지 않는다
  handle(VAULT_CHANNEL.reveal, (categoryPath: string, fileName: string | null) => {
    const path = fileName === null ? categoryDirectory(vault.layout, categoryPath) : noteFile(vault.layout, categoryPath, fileName);
    const inside = relative(vault.layout.notes, path);
    if (inside === "" || inside.startsWith("..") || isAbsolute(inside) || !existsSync(path)) throw new Error(ipcText().notInVault);
    shell.showItemInFolder(path);
  });

  handle(
    VAULT_CHANNEL.saveNote,
    async (
      categoryPath: string,
      fileName: string,
      html: string,
      author: ChangeAuthor = "user",
    ): Promise<SaveNoteReply> => {
      const outcome = await vault.saveNote(categoryPath, fileName, html, author);
      return outcome.ok
        ? { ok: true, note: toNoteSummary(outcome.record), html: outcome.html }
        : { ok: false, violations: outcome.violations };
    },
  );

  handle(
    VAULT_CHANNEL.saveEditedNote,
    async (categoryPath: string, fileName: string, html: string, expected: string): Promise<EditedNoteSaveReply> => {
      const outcome = await vault.saveEditedNote(categoryPath, fileName, html, expected);
      if (outcome.ok) return { ok: true, note: toNoteSummary(outcome.record), html: outcome.html };
      return "changedOnDisk" in outcome ? outcome : { ok: false, violations: outcome.violations };
    },
  );

  handle(VAULT_CHANNEL.assignHeadingId, (categoryPath: string, fileName: string, headingIndex: number, headingText: string): Promise<string | null> =>
    vault.assignHeadingId(categoryPath, fileName, headingIndex, headingText),
  );

  handle(
    VAULT_CHANNEL.createNote,
    async (
      categoryPath: string,
      title: string,
      author: ChangeAuthor = "user",
    ): Promise<CreateNoteReply> => {
      const created = await vault.createNote(categoryPath, title, author);
      const result: SaveReply = created.outcome.ok
        ? { ok: true, note: toNoteSummary(created.outcome.record) }
        : { ok: false, violations: created.outcome.violations };
      return { result, pathReport: created.pathReport };
    },
  );

  handle(VAULT_CHANNEL.copyNote, async (fromCategoryPath: string, fileName: string, toCategoryPath: string): Promise<CreateNoteReply> => {
    const created = await vault.copyNote(fromCategoryPath, fileName, toCategoryPath);
    const result: SaveReply = created.outcome.ok
      ? { ok: true, note: toNoteSummary(created.outcome.record) }
      : { ok: false, violations: created.outcome.violations };
    return { result, pathReport: created.pathReport };
  });

  handle(
    VAULT_CHANNEL.renameNote,
    async (categoryPath: string, fileName: string, title: string): Promise<SaveReply> => {
      const outcome = await vault.renameNote(categoryPath, fileName, title);
      return outcome.ok
        ? { ok: true, note: toNoteSummary(outcome.record) }
        : { ok: false, violations: outcome.violations };
    },
  );

  handle(
    VAULT_CHANNEL.moveNote,
    async (
      fromCategoryPath: string,
      fileName: string,
      toCategoryPath: string,
    ): Promise<MoveNoteReply> => {
      const moved = await vault.moveNote(fromCategoryPath, fileName, toCategoryPath);
      return {
        note: moved.record === null ? null : toNoteSummary(moved.record),
        pathReport: moved.pathReport,
      };
    },
  );

  handle(VAULT_CHANNEL.trashNote, async (categoryPath: string, fileName: string): Promise<TrashEntrySummary> =>
    toTrashSummary(await vault.trashNote(categoryPath, fileName)),
  );

  handle(
    VAULT_CHANNEL.createCategory,
    (parentPath: string, title: string): Promise<CreateCategoryReply> =>
      vault.createCategory(parentPath, title),
  );

  handle(VAULT_CHANNEL.renameCategory, (categoryPath: string, title: string): Promise<MoveCategoryReply> =>
    vault.renameCategory(categoryPath, title),
  );

  handle(
    VAULT_CHANNEL.moveCategory,
    (categoryPath: string, toParentPath: string): Promise<MoveCategoryReply> =>
      vault.moveCategory(categoryPath, toParentPath),
  );

  handle(VAULT_CHANNEL.trashCategory, async (categoryPath: string): Promise<TrashEntrySummary> =>
    toTrashSummary(await vault.trashCategory(categoryPath)),
  );

  handle(VAULT_CHANNEL.createFolderNote, async (categoryPath: string): Promise<CreateNoteReply> => {
    const created = await vault.createFolderNote(categoryPath);
    const result: SaveReply = created.outcome.ok
      ? { ok: true, note: toNoteSummary(created.outcome.record) }
      : { ok: false, violations: created.outcome.violations };
    return { result, pathReport: created.pathReport };
  });

  handle(VAULT_CHANNEL.removeFolderNote, async (categoryPath: string): Promise<TrashEntrySummary | null> => {
    const entry = await vault.removeFolderNote(categoryPath);
    return entry === null ? null : toTrashSummary(entry);
  });

  handle(VAULT_CHANNEL.setChildOrder, (categoryPath: string, order: unknown) => {
    if (!Array.isArray(order) || !order.every((name) => typeof name === "string")) throw new Error(ipcText().orderNotNames);
    return vault.setChildOrder(categoryPath, order as string[]);
  });

  handle(VAULT_CHANNEL.setFolderAiHidden, (categoryPath: string, hidden: boolean) => vault.setFolderAiHidden(categoryPath, hidden === true));

  handle(VAULT_CHANNEL.versions, async (noteId: string): Promise<readonly NoteVersionSummary[]> =>
    (await vault.versions(noteId)).map((version) => ({ ...version })),
  );
  handle(VAULT_CHANNEL.readVersion, (noteId: string, versionId: string) => vault.readVersion(noteId, versionId));
  handle(VAULT_CHANNEL.versionScenes, (noteId: string, versionId: string) => vault.versionScenes(noteId, versionId));
  handle(VAULT_CHANNEL.changedVersionScenes, (noteId: string, versionId: string) => vault.changedVersionScenes(noteId, versionId));
  handle(VAULT_CHANNEL.restoreVersion, async (categoryPath: string, fileName: string, versionId: string, composites: Readonly<Record<string, Uint8Array>> = {}): Promise<SaveNoteReply> => {
    const outcome = await vault.restoreVersion(categoryPath, fileName, versionId, new Map(Object.entries(composites)));
    return outcome.ok
      ? { ok: true, note: toNoteSummary(outcome.record), html: outcome.html }
      : { ok: false, violations: outcome.violations };
  });
  handle(VAULT_CHANNEL.trashEntries, async (): Promise<readonly TrashEntrySummary[]> => (await vault.trashEntries()).map(toTrashSummary));
  handle(VAULT_CHANNEL.restoreTrash, async (id: string): Promise<RestoredTrashItem> => ({ ...(await vault.restoreTrashEntry(id)) }));
  handle(VAULT_CHANNEL.deleteTrash, (id: string) => vault.deleteTrashEntry(id));

  handle(VAULT_CHANNEL.importImage, async (png: Uint8Array): Promise<ImportImageReply> => {
    const { imageId, width, height } = await vault.importImage(png);
    return { imageId, width, height };
  });

  handle(VAULT_CHANNEL.createCanvas, async (): Promise<ImportImageReply> => {
    const { imageId, width, height } = await vault.createCanvas();
    return { imageId, width, height };
  });

  handle(
    VAULT_CHANNEL.beginImageEdit,
    (imageId: string, note: { readonly categoryPath: string; readonly fileName: string }, referencesInNote: number) =>
      vault.beginImageEdit(imageIdOf(imageId), note, referencesInNote),
  );

  handle(VAULT_CHANNEL.saveImageEdit, (imageId: string, scene: Scene, compositePng: Uint8Array, pictures: readonly ScenePicture[] = [], note: NoteLocation | null = null) =>
    vault.saveImageEdit(imageIdOf(imageId), scene, compositePng, picturesOf(pictures), note === null ? {} : { note }),
  );

  handle(VAULT_CHANNEL.appearance, () => vault.config.appearance);
  handle(VAULT_CHANNEL.updateAppearance, async (patch: Partial<VaultAppearance>) => {
    const saved = await vault.updateAppearance(patch);
    broadcastSettingsChanged();
    return saved;
  });
  handle(VAULT_CHANNEL.favorites, () => vault.config.favorites);
  handle(VAULT_CHANNEL.updateFavorites, (noteIds: readonly string[]) => vault.updateFavorites(noteIds));

  handle(VAULT_CHANNEL.readScene, (imageId: string) => vault.readScene(imageIdOf(imageId)));

  handle(VAULT_CHANNEL.restoreComposite, (imageId: string, compositePng: Uint8Array) =>
    vault.restoreComposite(imageIdOf(imageId), compositePng),
  );

  handle(VAULT_CHANNEL.copyImage, async (imageId: string, source: ImageCopySource) => {
    const file = source === "original" ? ORIGINAL_FILE : COMPOSITE_FILE;
    const png = await readFile(toLongPath(assetFile(vault.layout, imageIdOf(imageId), file))).catch(() => null);
    if (png === null) throw new Error(ipcText().unreadableImage);
    await writePngToClipboard(png);
  });

  const unsubscribe = vault.onExternalChange((changes) => {
    windowOf()?.webContents.send(VAULT_EVENT.externalChange, changes);
  });
  const unsubscribeImages = vault.onExternalImageChange((imageIds) => {
    windowOf()?.webContents.send(VAULT_EVENT.externalImageChange, imageIds);
  });

  return () => {
    unsubscribe();
    unsubscribeImages();
    for (const channel of Object.values(VAULT_CHANNEL)) {
      ipcMain.removeHandler(channel);
    }
  };
}
