import { withObjectParticle } from "@shared/i18n/korean.js";
import type { Translation } from "@shared/i18n/index.js";
import type { en, TreeSubject, TreeUndoKind } from "./en.js";

const notes = (count: number): string => `노트 ${count}개`;
const items = (count: number): string => `항목 ${count}개`;
const inside = (count: number): string => (count > 0 ? `(노트 ${count}개 포함)` : "");

/** 괄호 설명을 붙인 대상에 목적격 조사를 단다. 조사는 괄호 앞 말에 맞춘다: "폴더 2개(노트 5개 포함)를" */
function asObject(word: string, note = ""): string {
  return withObjectParticle(word).replace(word, () => word + note);
}

function subjectObject(target: TreeSubject): string {
  if (target.kind === "note") return withObjectParticle(`'${target.title}'`);
  if (target.kind === "folder") return asObject(`'${target.title}' 폴더`, inside(target.notesInside));
  if (target.folders === 0) return withObjectParticle(notes(target.notes));
  const folderPart = `폴더 ${target.folders}개`;
  if (target.notes === 0) return asObject(folderPart, inside(target.notesInFolders));
  // "개" 에 받침이 없어 늘 "와" 다
  return `${folderPart}${inside(target.notesInFolders)}와 ${withObjectParticle(notes(target.notes))}`;
}

const UNDONE_KO: Readonly<Record<Exclude<TreeUndoKind, "trash">, string>> = {
  createNote: "새 노트 만들기를 되돌렸습니다. 노트는 휴지통에 있습니다.",
  createFolder: "새 폴더 만들기를 되돌렸습니다. 폴더는 휴지통에 있습니다.",
  paste: "붙여넣기를 되돌렸습니다. 사본은 휴지통에 있습니다.",
  rename: "이름 바꾸기를 되돌렸습니다.",
  move: "옮기기를 되돌렸습니다.",
  sort: "정렬을 되돌렸습니다.",
  addFolderNote: "폴더 노트 추가하기를 되돌렸습니다. 폴더 노트는 휴지통에 있습니다.",
  removeFolderNote: "폴더 노트 지우기를 되돌렸습니다.",
};

export const ko: Translation<typeof en> = {
  panelLabel: "폴더",
  treeLabel: "폴더 트리",
  loadFailed: (reason) => `트리를 불러오지 못했습니다: ${reason}`,
  empty: "노트가 없습니다. 아래 버튼으로 새 노트나 폴더를 만드세요.",
  newNote: "새 노트",
  newNoteWithShortcut: (shortcut) => `새 노트 (${shortcut})`,
  newFolder: "새 폴더",
  collapseAll: "모두 접기",
  expandAll: "모두 펼치기",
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
  openToRight: "우측 분할로 열기",
  openBelow: "하단 분할로 열기",
  openSideBySide: "좌우 분할로 열기",
  openTopAndBottom: "상하 분할로 열기",
  copyNotesMenu: (count) => (count > 1 ? `노트 ${count}개 복사` : "복사"),
  pasteNotesMenu: (count) => (count > 1 ? `노트 ${count}개 붙여넣기` : "붙여넣기"),
  copyId: "ID 복사",
  copyPath: "경로 복사",
  copyNoteId: "노트 ID 복사",
  exportMenu: "내보내기…",
  versionHistory: "버전 기록",
  toLandscapePage: "가로 페이지로",
  toPortraitPage: "세로 페이지로",
  pageChangeFailed: "페이지 방향을 바꾸지 못했습니다.",
  showPageView: "페이지 구분 표시",
  hidePageView: "페이지 구분 숨기기",
  pageViewChangeFailed: "페이지 구분 표시를 바꾸지 못했습니다.",
  hideFromAi: "AI에게 숨기기",
  showToAi: "AI에게 숨기기 해제",
  aiHidden: "AI에게 숨김",
  hiddenFromAi: "AI의 목록과 검색에서 뺐습니다. AI가 파일을 직접 열면 읽을 수 있습니다.",
  shownToAi: "AI의 목록과 검색에 다시 나옵니다.",
  aiHiddenFailed: "AI에게 숨기기를 바꾸지 못했습니다",
  aiHiddenNotSaved: "노트를 저장하지 못했습니다.",
  rename: "이름 바꾸기",
  trashMenu: (count) => (count > 1 ? `${count}개 휴지통으로` : "휴지통으로"),
  sortMenu: "정렬",
  sortTitleAscending: "제목 (가나다순)",
  sortTitleDescending: "제목 (가나다 역순)",
  sortUpdatedNewest: "수정일 (최근 것부터)",
  sortUpdatedOldest: "수정일 (오래된 것부터)",
  sortCreatedNewest: "만든 날 (최근 것부터)",
  sortCreatedOldest: "만든 날 (오래된 것부터)",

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
  sortFailed: "정렬하지 못했습니다",
  moveFailed: "옮기지 못했습니다",
  moved: (target) => `${subjectObject(target)} 옮겼습니다`,

  trashQuestion: (target) => `${subjectObject(target)} 휴지통으로 옮길까요?`,
  trashConfirmBody: "휴지통에서 30일 동안 되살릴 수 있습니다.",
  trashConfirm: "휴지통으로 옮기기",
  trashed: (target) => `${subjectObject(target)} 휴지통으로 옮겼습니다`,
  undo: "되돌리기",
  trashFailed: "휴지통으로 옮기지 못했습니다",
  restoreFailed: "되살리지 못했습니다",
  restored: "되살렸습니다",
  restoredToTop: "되살렸습니다. 원래 폴더가 없어 맨 위에 두었습니다.",

  undone: (kind) => UNDONE_KO[kind],
  cannotUndo: "되돌리지 못했습니다. 그사이 항목이 바뀌었습니다.",
};
