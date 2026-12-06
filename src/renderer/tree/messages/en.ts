/** 알림·확인 창이 가리키는 대상. 하나면 그 이름, 여럿이면 개수(폴더가 섞이면 항목) */
export type TreeSubject =
  | { readonly kind: "one"; readonly title: string }
  | { readonly kind: "notes"; readonly count: number }
  | { readonly kind: "items"; readonly count: number };

const notes = (count: number): string => (count === 1 ? "1 note" : `${count} notes`);
const items = (count: number): string => (count === 1 ? "1 item" : `${count} items`);

function subject(target: TreeSubject): string {
  if (target.kind === "one") return `"${target.title}"`;
  return target.kind === "notes" ? notes(target.count) : items(target.count);
}

export const en = {
  // 패널
  panelLabel: "Folders",
  treeLabel: "Folder tree",
  loadFailed: (reason: string) => `Couldn't load the folders: ${reason}`,
  empty: "No notes yet. Use the buttons below to create a note or folder.",
  newNote: "New note",
  newFolder: "New folder",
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
  copyNotesMenu: (count: number) => (count > 1 ? `Copy ${count} notes` : "Copy"),
  pasteNotesMenu: (count: number) => (count > 1 ? `Paste ${count} notes` : "Paste"),
  copyId: "Copy ID",
  copyPath: "Copy path",
  exportMenu: "Export…",
  versionHistory: "Version history",
  rename: "Rename",
  trashMenu: (count: number) => (count > 1 ? `Move ${count} items to Trash` : "Move to Trash"),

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
  moveFailed: "Couldn't move",
  moved: (target: TreeSubject) => `Moved ${subject(target)}.`,

  // 휴지통으로
  trashQuestion: (target: TreeSubject) => `Move ${subject(target)} to Trash?`,
  trashFolderQuestion: (folder: string, noteCount: number) => `Move the folder "${folder}" and the ${notes(noteCount)} in it to Trash?`,
  trashConfirmBody: "You can restore items from Trash for 30 days.",
  trashConfirm: "Move to Trash",
  trashed: (target: TreeSubject) => `Moved ${subject(target)} to Trash.`,
  undo: "Undo",
  trashFailed: "Couldn't move to Trash",
  restoreFailed: "Couldn't restore",
  restored: "Restored.",
  restoredToTop: "Restored. The original folder no longer exists, so it was placed at the top level.",
};
