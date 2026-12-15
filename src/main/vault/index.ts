export {
  assetDirectory,
  categoryDirectory,
  categoryMetaFile,
  isNoteFileName,
  layoutOf,
  noteFile,
  noteFileNameOf,
  segmentOfNoteFileName,
  CATEGORY_META_FILE,
  NOTE_EXTENSION,
  VAULT_CONFIG_FILE,
  type VaultLayout,
} from "./layout.js";

export {
  pathLengthStatus,
  reportPathLength,
  toLongPath,
  PATH_WARNING_THRESHOLD,
  WINDOWS_MAX_PATH,
  type PathLengthReport,
  type PathLengthStatus,
} from "./path-guard.js";

export {
  ensureCategory,
  entriesUnder,
  listCategoryChildren,
  moveCategory,
  parentCategoryPath,
  uniqueCategorySegment,
  readCategoryMeta,
  writeCategoryMeta,
  type CategoryChildren,
  type CategoryMeta,
  type MoveCategoryOutcome,
} from "./category-store.js";

export type { TrashItem } from "./trash.js";

export {
  assetFile,
  countImageReferences,
  duplicateImage,
  importImage,
  readScene,
  writeComposite,
  writeImageEdit,
  pngSize,
  COMPOSITE_FILE,
  ORIGINAL_FILE,
  SCENE_FILE,
  type AssetFileName,
  type ImportedImage,
} from "./asset-store.js";

export {
  openVault,
  type CreateCategoryOutcome,
  type ExternalChangeListener,
  type RestoredItem,
  type VaultChangeListener,
  type VaultOptions,
  type VaultSession,
  type ImageEditOrigin,
  type NoteLocation,
  type VersionScene,
} from "./vault.js";

export {
  ensureVaultStructure,
  readVaultConfig,
  writeVaultConfig,
  CURRENT_SCHEMA_VERSION,
  type VaultConfig,
} from "./config.js";
export { VaultTooNewError, vaultFormatOf } from "./format-upgrade.js";
export { readSettledFile } from "./partial-write.js";

export type { ChangeAuthor } from "./change-author.js";

export { createVersionStore, VERSION_KEEP_DAYS, VERSION_KEEP_LATEST, type NoteVersion, type VersionAuthor, type VersionStore } from "./versions.js";

export { whitePng } from "./blank-png.js";
export { trashUnusedAssets, UNUSED_ASSET_GRACE_DAYS } from "./asset-cleanup.js";
export { listTrash, TRASH_KEEP_DAYS, type TrashEntry } from "./trash-store.js";

export { aiHiddenNotes, containsAiHidden, isAiHiddenFolder, isAiHiddenNote, withoutAiHidden } from "./ai-hidden.js";

export {
  breadcrumbOf,
  buildTree,
  indexNotesById,
  type TreeCategory,
  type TreeEntry,
  type TreeNote,
} from "./tree.js";

export {
  watchVault,
  type VaultChange,
  type VaultChangeKind,
  type VaultWatcher,
  type VaultWatcherOptions,
} from "./watcher.js";

export {
  createNote,
  copyNote,
  copyTitleOf,
  moveNote,
  readNoteHtml,
  readNoteRecord,
  renameNote,
  retargetNoteImages,
  saveNoteHtml,
  uniqueNoteFileName,
  type CreateNoteOutcome,
  type MoveNoteOutcome,
  type NoteRecord,
  type SaveOutcome,
} from "./note-store.js";
