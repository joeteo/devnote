import { withObjectParticle } from "@shared/i18n/korean.js";
import type { Translation } from "@shared/i18n/index.js";
import type { en, TreeSubject } from "./en.js";

const notes = (count: number): string => `노트 ${count}개`;
const items = (count: number): string => `항목 ${count}개`;

function subject(target: TreeSubject): string {
  if (target.kind === "one") return `'${target.title}'`;
  return target.kind === "notes" ? notes(target.count) : items(target.count);
}

export const ko: Translation<typeof en> = {
  panelLabel: "폴더",
  treeLabel: "폴더 트리",
  loadFailed: (reason) => `트리를 불러오지 못했습니다: ${reason}`,
  empty: "노트가 없습니다. 아래 버튼으로 새 노트나 폴더를 만드세요.",
  newNote: "새 노트",
  newFolder: "새 폴더",
  trash: "휴지통",
  noteCount: notes,
  itemCount: items,

  newFolderName: "새 폴더 이름",
  newName: "새 이름",
  hasFolderNote: "폴더 노트가 있습니다. 이름을 누르면 엽니다",
  folderNote: "폴더 노트",
  unreadableNoteHint: "DevNote가 읽지 못하는 부분이 있습니다. 열면 읽기 전용입니다.",
  unreadableNote: "읽지 못하는 노트",
  unreadableInsideHint: "안에 DevNote가 읽지 못하는 노트가 있습니다",
  unreadableInside: "읽지 못하는 노트가 있음",
  noteCountTitle: (count) => `노트 ${count}개 (하위 폴더 포함)`,

  addFolderNote: "폴더 노트 추가하기",
  removeFolderNote: "폴더 노트 지우기",
  copyNotesMenu: (count) => (count > 1 ? `노트 ${count}개 복사` : "복사"),
  pasteNotesMenu: (count) => (count > 1 ? `노트 ${count}개 붙여넣기` : "붙여넣기"),
  copyId: "ID 복사",
  copyPath: "경로 복사",
  exportMenu: "내보내기…",
  versionHistory: "버전 기록",
  rename: "이름 바꾸기",
  trashMenu: (count) => (count > 1 ? `${count}개 휴지통으로` : "휴지통으로"),

  addFolderNoteCommand: "트리에서 고른 폴더에 폴더 노트 추가하기",
  removeFolderNoteCommand: "트리에서 고른 폴더의 폴더 노트 지우기",
  copyNotesCommand: "트리에서 고른 노트 복사",
  pasteNotesCommand: "복사한 노트 붙여넣기",
  renameCommand: "트리에서 고른 항목 이름 바꾸기",
  trashCommand: "트리에서 고른 항목 휴지통으로",

  untitledNote: "제목 없음",
  validationFailed: "검증 실패",
  revealFailed: "탐색기를 열지 못했습니다",
  pathTooLong: (length, limit) => `경로가 ${length}자로 Windows 제한(${limit}자)을 넘습니다. 상위 폴더 이름을 줄이거나 Vault를 더 짧은 경로로 옮기세요.`,
  pathNearLimit: (length, limit) => `경로가 ${length}자로 Windows 제한(${limit}자)에 가깝습니다. 상위 폴더 이름을 줄이거나 Vault를 더 짧은 경로로 옮기세요.`,
  createFolderNoteFailed: "폴더 노트를 만들지 못했습니다",
  removeFolderNoteFailed: "폴더 노트를 지우지 못했습니다",
  folderNoteTrashed: (folder) => `'${folder}' 폴더 노트를 휴지통으로 옮겼습니다`,
  createNoteFailed: "노트를 만들지 못했습니다",
  noteCopied: (title) => `'${title}' 노트를 복사했습니다`,
  notesCopied: (count) => `노트 ${count}개를 복사했습니다`,
  pasteFailed: "노트를 붙여 넣지 못했습니다",
  folderCreated: (title) => `'${title}' 폴더를 만들었습니다`,
  createFolderFailed: "폴더를 만들지 못했습니다",
  renameFailed: "이름을 바꾸지 못했습니다",
  moveFailed: "옮기지 못했습니다",
  moved: (target) => `${withObjectParticle(subject(target))} 옮겼습니다`,

  trashQuestion: (target) => `${withObjectParticle(subject(target))} 휴지통으로 옮길까요?`,
  trashFolderQuestion: (folder, noteCount) => `'${folder}' 폴더와 안의 노트 ${noteCount}개를 휴지통으로 옮길까요?`,
  trashConfirmBody: "휴지통에서 30일 동안 되살릴 수 있습니다.",
  trashConfirm: "휴지통으로 옮기기",
  trashed: (target) => `${withObjectParticle(subject(target))} 휴지통으로 옮겼습니다`,
  undo: "되돌리기",
  trashFailed: "휴지통으로 옮기지 못했습니다",
  restoreFailed: "되살리지 못했습니다",
  restored: "되살렸습니다",
  restoredToTop: "되살렸습니다. 원래 폴더가 없어 맨 위에 두었습니다.",
};
