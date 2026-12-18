/** 알림·확인 창이 가리키는 대상. 하나면 그 이름, 여럿이면 폴더·노트 개수. 폴더 안 노트 수는 하위 폴더까지 센다 */
export type TreeSubject =
  | { readonly kind: "note"; readonly title: string }
  | { readonly kind: "folder"; readonly title: string; readonly notesInside: number }
  | { readonly kind: "many"; readonly folders: number; readonly notesInFolders: number; readonly notes: number };

/** 되돌릴 수 있는 트리 작업 */
export type TreeUndoKind = "trash" | "createNote" | "createFolder" | "paste" | "rename" | "move" | "sort" | "addFolderNote" | "removeFolderNote";

const UNDONE_EN: Readonly<Record<Exclude<TreeUndoKind, "trash">, string>> = {
  createNote: "Undid the new note. It's in Trash.",
  createFolder: "Undid the new folder. It's in Trash.",
  paste: "Undid the paste. The copies are in Trash.",
  rename: "Undid the rename.",
  move: "Undid the move.",
  sort: "Undid the sort.",
  addFolderNote: "Undid adding the folder note. It's in Trash.",
  removeFolderNote: "Undid removing the folder note.",
};

const notes = (count: number): string => (count === 1 ? "1 note" : `${count} notes`);
const items = (count: number): string => (count === 1 ? "1 item" : `${count} items`);
const folders = (count: number): string => (count === 1 ? "1 folder" : `${count} folders`);
const inside = (count: number): string => (count > 0 ? ` (${notes(count)})` : "");

function subject(target: TreeSubject): string {
  if (target.kind === "note") return `"${target.title}"`;
  if (target.kind === "folder") return `the folder "${target.title}"${inside(target.notesInside)}`;
  const parts = [target.folders > 0 ? folders(target.folders) + inside(target.notesInFolders) : "", target.notes > 0 ? notes(target.notes) : ""];
  return parts.filter((part) => part !== "").join(" and ");
}

export const en = {
  // 패널
  panelLabel: "Folders",
  treeLabel: "Folder tree",
  loadFailed: (reason: string) => `Couldn't load the folders: ${reason}`,
  empty: "No notes yet. Use the buttons below to create a note or folder.",
  newNote: "New note",
  newNoteWithShortcut: (shortcut: string) => `New note (${shortcut})`,
  newFolder: "New folder",
  collapseAll: "Collapse all",
  expandAll: "Expand all",
  trash: "Trash",
  noteCount: notes,
  itemCount: items,

  // 줄
  newFolderName: "New folder name",
  newName: "New name",
  hasFolderNote: "Has a folder note. Click the name to open it.",
  folderNote: "Folder note",
  unreadableNoteHint: "DevNote can't read part of this note. It opens as read-only.",
  unreadableNote: "Unreadable note",
  unreadableInsideHint: "Contains notes DevNote can't read",
  unreadableInside: "Contains unreadable notes",
  noteCountTitle: (count: number) => `${notes(count)} (including subfolders)`,

  // 우클릭 메뉴
  addFolderNote: "Add folder note",
  removeFolderNote: "Remove folder note",
  openToRight: "Open to the Right",
  openBelow: "Open Below",
  openSideBySide: "Open Side by Side",
  openTopAndBottom: "Open Top and Bottom",
  copyNotesMenu: (count: number) => (count > 1 ? `Copy ${count} notes` : "Copy"),
  pasteNotesMenu: (count: number) => (count > 1 ? `Paste ${count} notes` : "Paste"),
  copyId: "Copy ID",
  copyPath: "Copy path",
  copyNoteId: "Copy note ID",
  exportMenu: "Export…",
  versionHistory: "Version history",
  toLandscapePage: "Landscape pages",
  toPortraitPage: "Portrait pages",
  pageChangeFailed: "Couldn't change the page orientation.",
  showPageView: "Show page breaks",
  hidePageView: "Hide page breaks",
  pageViewChangeFailed: "Couldn't change the page breaks.",
  hideFromAi: "Hide from AI",
  showToAi: "Stop hiding from AI",
  aiHidden: "Hidden from AI",
  hiddenFromAi: "Removed from AI lists and search. AI can still read the file if it opens it directly.",
  shownToAi: "AI can list and search it again.",
  aiHiddenFailed: "Couldn't change whether AI can see it",
  aiHiddenNotSaved: "The note couldn't be saved.",
  rename: "Rename",
  trashMenu: (count: number) => (count > 1 ? `Move ${count} items to Trash` : "Move to Trash"),
  sortMenu: "Sort",
  sortTitleAscending: "Title (A to Z)",
  sortTitleDescending: "Title (Z to A)",
  sortUpdatedNewest: "Date modified (newest first)",
  sortUpdatedOldest: "Date modified (oldest first)",
  sortCreatedNewest: "Date created (newest first)",
  sortCreatedOldest: "Date created (oldest first)",

  // 명령 팔레트
  addFolderNoteCommand: "Add folder note to selected folder",
  removeFolderNoteCommand: "Remove folder note from selected folder",
  copyNotesCommand: "Copy selected notes",
  pasteNotesCommand: "Paste copied notes",
  renameCommand: "Rename selected item",
  trashCommand: "Move selected items to Trash",

  // 조작 결과
  untitledNote: "Untitled",
  validationFailed: "validation failed",
  revealFailed: "Couldn't open the file manager",
  pathTooLong: (length: number, limit: number) =>
    `The path is ${length} characters, over the Windows limit of ${limit}. Shorten the parent folder names or move the vault to a shorter path.`,
  pathNearLimit: (length: number, limit: number) =>
    `The path is ${length} characters, close to the Windows limit of ${limit}. Shorten the parent folder names or move the vault to a shorter path.`,
  createFolderNoteFailed: "Couldn't create the folder note",
  removeFolderNoteFailed: "Couldn't remove the folder note",
  folderNoteTrashed: (folder: string) => `Moved the folder note of "${folder}" to Trash.`,
  createNoteFailed: "Couldn't create the note",
  noteCopied: (title: string) => `Copied "${title}".`,
  notesCopied: (count: number) => `Copied ${notes(count)}.`,
  pasteFailed: "Couldn't paste the note",
  folderCreated: (title: string) => `Created folder "${title}".`,
  createFolderFailed: "Couldn't create the folder",
  renameFailed: "Couldn't rename",
  sortFailed: "Couldn't sort",
  moveFailed: "Couldn't move",
  moved: (target: TreeSubject) => `Moved ${subject(target)}.`,

  // 휴지통으로
  trashQuestion: (target: TreeSubject) => `Move ${subject(target)} to Trash?`,
  trashConfirmBody: "You can restore items from Trash for 30 days.",
  trashConfirm: "Move to Trash",
  trashed: (target: TreeSubject) => `Moved ${subject(target)} to Trash.`,
  undo: "Undo",
  trashFailed: "Couldn't move to Trash",
  restoreFailed: "Couldn't restore",
  restored: "Restored.",
  restoredToTop: "Restored. The original folder no longer exists, so it was placed at the top level.",

  // 되돌리기(트리 Ctrl+Z). 휴지통으로 옮긴 것은 되살리기 알림이 따로 있다
  undone: (kind: Exclude<TreeUndoKind, "trash">) => UNDONE_EN[kind],
  cannotUndo: "Couldn't undo. The items changed since then.",
};
