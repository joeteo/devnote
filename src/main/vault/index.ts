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
  trashCategory,
  uniqueCategorySegment,
  readCategoryMeta,
  writeCategoryMeta,
  type CategoryChildren,
  type CategoryMeta,
  type MoveCategoryOutcome,
} from "./category-store.js";

export { refuseTrash, type TrashItem } from "./trash.js";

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
  type VaultChangeListener,
  type VaultOptions,
  type VaultSession,
} from "./vault.js";

export {
  ensureVaultStructure,
  readVaultConfig,
  writeVaultConfig,
  CURRENT_SCHEMA_VERSION,
  type VaultConfig,
} from "./config.js";

export {
  authorOfMessage,
  createHistory,
  ensureRepository,
  listCommits,
  type ChangeAuthor,
  type CommitRecord,
  type HistoryOptions,
  type VaultHistory,
} from "./history.js";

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
  duplicateNote,
  copyTitleOf,
  moveNote,
  readNoteHtml,
  readNoteRecord,
  renameNote,
  retargetNoteImages,
  saveNoteHtml,
  trashNote,
  uniqueNoteFileName,
  type CreateNoteOutcome,
  type MoveNoteOutcome,
  type NoteRecord,
  type SaveOutcome,
} from "./note-store.js";
