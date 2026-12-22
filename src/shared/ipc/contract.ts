import type { Violation } from "../schema/index.js";
import type { Scene, ScenePicture } from "../scene/index.js";
import type { AppSettings, VaultAppearance } from "../app-settings.js";
import type { Locale } from "../i18n/locales.js";
import type { LinkedNote, SearchHit, SearchOptions, UnreadableNote } from "../search/index.js";
import type { ExportDocumentRequest, ExportFormat, ExportReport, MarkdownExportRequest } from "../export.js";
import type { AppJobResult, ExportJobRequest, MarksViewRequest } from "../app-job.js";
import type { AboutInfo, UpdateState } from "../app-update.js";
import type { LicenseBundle } from "../third-party-notices.js";
import type { VersionNotes } from "../release-notes.js";
import type { AiToolId, OtherAiToolId } from "../ai-tools.js";

/** 클립보드에 넣을 그림: 표시를 올린 결과 또는 편집 전 원본 */
export type ImageCopySource = "composite" | "original";

/**
 * main 과 renderer 가 함께 쓰는 IPC 계약.
 * 채널 이름과 타입을 한 곳에 두어 양쪽이 어긋나지 않게 한다.
 */

export const VAULT_CHANNEL = {
  tree: "vault:tree",
  readNote: "vault:read-note",
  saveNote: "vault:save-note",
  saveEditedNote: "vault:save-edited-note",
  assignHeadingId: "vault:assign-heading-id",
  createNote: "vault:create-note",
  copyNote: "vault:copy-note",
  renameNote: "vault:rename-note",
  moveNote: "vault:move-note",
  trashNote: "vault:trash-note",
  createCategory: "vault:create-category",
  renameCategory: "vault:rename-category",
  moveCategory: "vault:move-category",
  trashCategory: "vault:trash-category",
  setChildOrder: "vault:set-child-order",
  setFolderAiHidden: "vault:set-folder-ai-hidden",
  createFolderNote: "vault:create-folder-note",
  removeFolderNote: "vault:remove-folder-note",
  versions: "vault:versions",
  readVersion: "vault:read-version",
  versionScenes: "vault:version-scenes",
  changedVersionScenes: "vault:changed-version-scenes",
  restoreVersion: "vault:restore-version",
  trashEntries: "vault:trash-entries",
  restoreTrash: "vault:restore-trash",
  deleteTrash: "vault:delete-trash",
  importImage: "vault:import-image",
  createCanvas: "vault:create-canvas",
  beginImageEdit: "vault:begin-image-edit",
  saveImageEdit: "vault:save-image-edit",
  readScene: "vault:read-scene",
  restoreComposite: "vault:restore-composite",
  copyImage: "vault:copy-image",
  appearance: "vault:appearance",
  updateAppearance: "vault:update-appearance",
  favorites: "vault:favorites",
  updateFavorites: "vault:update-favorites",
  info: "vault:info",
  reveal: "vault:reveal",
} as const;

/** 파일 링크(설계서 4.5절·9절). 경로는 data-file 값으로 주고받는다 */
export const FILE_CHANNEL = {
  inspect: "files:inspect",
  open: "files:open",
  reveal: "files:reveal",
  pick: "files:pick",
} as const;

/** 파일 링크가 가리키는 것. unchecked 는 보지 않은 것(공유 드라이브 경로 등) */
export type FileLinkState = "file" | "folder" | "missing" | "unchecked";

/** 열기 결과. confirm 은 바로 열지 않는 종류라 사용자에게 물어야 한다 */
export type FileOpenOutcome = "opened" | "confirm" | "missing";

/** main 에서 renderer 로 밀어내는 채널. */
export const VAULT_EVENT = {
  externalChange: "vault:external-change",
  /** 밖에서 그림의 합성 결과를 바꿨다(이미지 ID 목록). 그 그림을 다시 읽는다 */
  externalImageChange: "vault:external-image-change",
} as const;

/** 검색 색인(설계서 6절). */
export const SEARCH_CHANNEL = {
  query: "search:query",
  backlinks: "search:backlinks",
  headingIds: "search:heading-ids",
  rebuild: "search:rebuild",
  /** 저장 형식에 맞지 않는 노트들 */
  unreadable: "search:unreadable",
} as const;

/** 내보내기(설계서 10절). */
export const EXPORT_CHANNEL = {
  pickTarget: "export:pick-target",
  document: "export:document",
  markdown: "export:markdown",
  reveal: "export:reveal",
} as const;

/** 노트 밖으로 그림 복사(설계서 5.6절·9.5절) */
export const CLIPBOARD_CHANNEL = {
  writePng: "clipboard:write-png",
  diagramFontCss: "clipboard:diagram-font-css",
} as const;

/** AI 도구 연결(설계서 11.7절) */
export const AI_TOOLS_CHANNEL = {
  info: "ai-tools:info",
  connect: "ai-tools:connect",
  disconnect: "ai-tools:disconnect",
  manual: "ai-tools:manual",
  revealConfig: "ai-tools:reveal-config",
  otherTools: "ai-tools:other-tools",
} as const;

/** missing: 이 PC 에서 그 도구를 찾지 못했다 */
export type AiToolStatus = "missing" | "disconnected" | "connected";

/** 터미널에 붙여 넣을 명령 */
export interface AiToolCommands {
  readonly add: string;
  readonly check: string;
  readonly remove: string;
}

/** [직접 하기]: 터미널 명령(commands)과 설정 파일에 넣을 글(file). Codex 는 둘 다, Claude Code 는 명령, Claude Desktop 은 파일 */
export interface AiToolManual {
  readonly commands?: AiToolCommands;
  readonly file?: { readonly path: string; readonly text: string };
}

/** "다른 AI 도구" 하나의 [직접 하기]: 설정 파일(앱 안 메뉴로만 여는 도구는 null)과 넣을 글 */
export interface OtherAiToolGuide {
  readonly path: string | null;
  readonly text: string;
}

export interface AiToolInfo {
  readonly status: AiToolStatus;
}

/** 창 없는 일(MCP 가 맡긴 내보내기·표시 그리기). 화면이 할 일을 받고 결과를 돌려준다 */
export const JOB_CHANNEL = {
  exportRequest: "job:export-request",
  marksRequest: "job:marks-request",
  done: "job:done",
} as const;

export const SEARCH_EVENT = {
  /** 색인이 바뀌었다. 열린 검색 결과와 백링크를 새로 묻는다. */
  updated: "search:updated",
} as const;

/** 창 수명 주기. 닫기 전에 renderer 가 미저장 변경을 흘려보낼 기회를 준다. */
export const APP_CHANNEL = {
  /** renderer 가 닫기 요청을 받았다. 이후로는 시간 제한 없이 답을 기다린다(사용자에게 묻는 중일 수 있다). */
  closeHold: "app:close-hold",
  /** 닫아도 되는지 답한다. false 면 닫기를 취소한다. */
  readyToClose: "app:ready-to-close",
  /** 바깥 링크(http·https·mailto)를 기본 브라우저나 메일 앱으로 연다. */
  openExternal: "app:open-external",
  settings: "app:settings",
  updateSettings: "app:update-settings",
  revealVault: "app:reveal-vault",
  pickVaultFolder: "app:pick-vault-folder",
  switchVault: "app:switch-vault",
  about: "app:about",
  licenses: "app:licenses",
  /** 열린 Vault 가 있는가, 없으면 첫 화면에 보일 것 */
  startup: "app:startup",
  /** 시작할 때 여는 Vault 가 열리면 답한다. 열기에 실패하면 그 오류로. preload 가 Vault·검색·내보내기 채널 앞에서 기다린다 */
  vaultOpened: "app:vault-opened",
  /** 첫 화면의 새 Vault 위치 고르기. 확인 창 없이 폴더만 고른다 */
  pickFolder: "app:pick-folder",
  /** 화면 언어. preload 가 화면을 그리기 전에 동기로 묻는다 */
  locale: "app:locale",
  /** 열어 달라고 받은 노트 ID 를 꺼낸다(MCP open_in_app). 없으면 null */
  takeOpenNoteRequest: "app:take-open-note-request",
  /** 업데이트 뒤 첫 실행이면 보일 지금 버전의 노트. 한 번만 내준다 */
  takeWhatsNew: "app:take-whats-new",
  /** 지금 버전의 릴리스 노트(설정 > 정보의 [보기]) */
  currentReleaseNotes: "app:current-release-notes",
  /** 설정 창을 연다(분류를 주면 그 분류로). 이미 열려 있으면 앞으로 가져온다 */
  openSettings: "app:open-settings",
  /** 설정 창이 노트 창에 맡기는 일(Vault 바꾸기·새 기능 보기) */
  askNoteWindow: "app:ask-note-window",
} as const;

/** 설정 창의 분류. 이 순서로 보인다 */
export const SETTINGS_SECTIONS = ["general", "appearance", "mcp", "help", "about"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: unknown): value is SettingsSection {
  return SETTINGS_SECTIONS.some((section) => section === value);
}

/** 설정 창이 노트 창에 맡기는 일. 편집 중인 노트가 노트 창에 있어 저장을 거쳐야 하는 일은 노트 창이 한다 */
export type NoteWindowRequest = { readonly kind: "switchVault"; readonly folder: string } | { readonly kind: "showWhatsNew" };

/**
 * 앱을 띄울 때의 상태. 열 Vault 가 정해져 있지 않거나(첫 실행) 지난번 Vault 를 찾지 못하면 첫 화면에서 고른다.
 * problem: 지난번 Vault 를 열지 못한 까닭(없음 · 더 새 형식), suggested: 새 Vault 의 기본 위치
 */
export type StartupState =
  | { readonly kind: "ready" }
  | { readonly kind: "choose"; readonly problem: VaultProblem | null; readonly suggested: PickedFolder };

export interface VaultProblem {
  readonly kind: "missing" | "too-new";
  readonly path: string;
}

export interface PickedFolder {
  readonly path: string;
  /** 이미 DevNote Vault 다 */
  readonly isVault: boolean;
}

/** 업데이트(설계서 13절) */
export const UPDATE_CHANNEL = {
  state: "update:state",
  /** 사용자가 누른 확인 */
  check: "update:check",
  /** 받아 둔 새 판으로 다시 시작 */
  install: "update:install",
} as const;

export const UPDATE_EVENT = {
  changed: "update:changed",
} as const;

/**
 * 편집기가 이미지 파일을 읽는 주소. `devnote-asset://<이미지 ID>/composite.png`.
 * 노트 파일의 상대 경로 src 는 노트 위치에 따라 달라서 화면에는 쓰지 않는다.
 */
export const ASSET_SCHEME = "devnote-asset";

export function assetUrl(imageId: string, fileName: "composite.png" | "original.png" | `picture-${string}.png`): string {
  return `${ASSET_SCHEME}://${imageId}/${fileName}`;
}

export const APP_EVENT = {
  beforeClose: "app:before-close",
  /** 노트를 열어 달라는 요청이 왔다. takeOpenNoteRequest 로 꺼낸다 */
  openNoteRequested: "app:open-note-requested",
  /** 앱 설정이나 Vault 보기 설정이 바뀌었다. 모든 창이 다시 읽는다 */
  settingsChanged: "app:settings-changed",
  /** 설정 창이 맡긴 일(NoteWindowRequest) */
  noteWindowRequest: "app:note-window-request",
  /** 열린 설정 창에 이 분류를 보이라고 한다(F1·? 단추) */
  showSettingsSection: "app:show-settings-section",
} as const;

export type ChangeAuthor = "user" | "ai";

export interface NoteSummary {
  readonly id: string;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
  readonly updated: string | null;
}

export interface TreeNoteNode extends NoteSummary {
  readonly kind: "note";
  /** 만든 시각(ISO). 폴더 정렬에 쓴다. 메타에 없으면 null */
  readonly created: string | null;
  /** 가로 페이지 노트만 있다(세로가 기본) */
  readonly page?: "landscape";
  /** 페이지 구분 표시를 켠 노트만 있다 */
  readonly pageView?: true;
  /** 자기에게 켠 "AI에게 숨기기" 만 있다. 위 폴더 때문에 숨은 것은 적지 않는다 */
  readonly aiHidden?: true;
}

export interface TreeCategoryNode {
  readonly kind: "category";
  readonly path: string;
  readonly title: string;
  readonly depth: number;
  readonly noteCount: number;
  /** 폴더 노트의 노트 ID. 트리에서는 따로 보이지 않고 폴더 줄이 대신한다 */
  readonly introNoteId: string | null;
  /** 자기에게 켠 "AI에게 숨기기" 만 있다 */
  readonly aiHidden?: true;
  readonly children: readonly TreeNode[];
}

export type TreeNode = TreeCategoryNode | TreeNoteNode;

export interface PathLengthReport {
  readonly status: "ok" | "warn" | "tooLong";
  readonly length: number;
  readonly limit: number;
  readonly path: string;
}

export type SaveReply =
  | { readonly ok: true; readonly note: NoteSummary }
  | { readonly ok: false; readonly violations: readonly Violation[] };

/** 본문 저장의 답. 성공하면 실제로 쓴 정규화 결과를 함께 준다. 바깥 변경과 자기 쓰기를 가리는 데 쓴다. */
export type SaveNoteReply =
  | { readonly ok: true; readonly note: NoteSummary; readonly html: string }
  | { readonly ok: false; readonly violations: readonly Violation[] };

/** 편집기 저장. 파일이 편집기가 모르는 내용으로 바뀌었으면 쓰지 않고 지금 내용을 돌려준다(지워졌으면 null) */
export type EditedNoteSaveReply = SaveNoteReply | { readonly ok: false; readonly changedOnDisk: string | null };

export interface CreateNoteReply {
  readonly result: SaveReply;
  readonly pathReport: PathLengthReport;
}

export interface MoveNoteReply {
  /** 옮긴 뒤 메타를 읽지 못하면 null. 파일은 이미 옮겨져 있다. */
  readonly note: NoteSummary | null;
  readonly pathReport: PathLengthReport;
}

export interface CreateCategoryReply {
  readonly path: string;
  readonly pathReport: PathLengthReport;
}

/** 옮기거나 이름을 바꾼 카테고리의 새 경로. 안에서 가장 긴 파일 경로로 길이를 보고한다. */
export interface MoveCategoryReply {
  readonly path: string;
  readonly pathReport: PathLengthReport;
}

/** 버전을 만든 쪽. 나 · AI · 외부 프로그램 · 되돌림(설계서 7.1절) */
export type VersionAuthor = "user" | "ai" | "external" | "restore";

/** 버전 기록에 남은 그림 하나의 장면 */
export interface VersionSceneSummary {
  readonly imageId: string;
  readonly scene: Scene;
}

export interface NoteVersionSummary {
  readonly id: string;
  /** ISO 시각 */
  readonly at: string;
  readonly author: VersionAuthor;
}

/** 휴지통 항목(설계서 7.3절) */
export interface TrashEntrySummary {
  readonly id: string;
  readonly kind: "note" | "folder";
  readonly title: string;
  /** 지우기 전 부모 폴더 경로. 맨 위는 "" */
  readonly parentPath: string;
  /** ISO 시각 */
  readonly deletedAt: string;
  readonly author: ChangeAuthor;
  readonly noteCount: number;
}

/** 휴지통에서 되살린 것과 그 자리. 원래 폴더가 없어졌으면 맨 위로 돌아간다(movedToRoot) */
export type RestoredTrashItem =
  | { readonly kind: "note"; readonly categoryPath: string; readonly fileName: string; readonly noteId: string; readonly movedToRoot: boolean }
  | { readonly kind: "folder"; readonly path: string; readonly movedToRoot: boolean };

export interface ImportImageReply {
  readonly imageId: string;
  readonly width: number;
  readonly height: number;
}

export interface VaultInfo {
  readonly root: string;
  readonly schemaVersion: number;
  readonly createdAt: string;
}

export interface ExternalChange {
  readonly kind: "added" | "changed" | "removed";
  readonly path: string;
}

/** preload 가 `window.devnote` 로 노출하는 모양. */
export interface DevNoteApi {
  readonly version: string;
  readonly app: {
    /**
     * 창이 닫히기 직전에 불린다. 돌려준 Promise 가 끝나야 창이 닫히고, false 로 끝나면 닫지 않는다.
     * 등록 해제 함수를 돌려준다.
     */
    onBeforeClose(listener: () => Promise<boolean>): () => void;
    /** 노트를 열어 달라는 요청이 오면 불린다. 등록 해제 함수를 돌려준다 */
    onOpenNoteRequested(listener: () => void): () => void;
    /** 받아 둔 열기 요청의 노트 ID 를 꺼낸다. 없으면 null */
    takeOpenNoteRequest(): Promise<string | null>;
    /** http · https · mailto 만 연다. 나머지는 거부한다. */
    openExternal(url: string): Promise<void>;
    settings(): Promise<AppSettings>;
    /** 바꾼 항목만 넘긴다. 저장한 뒤의 전체 설정을 돌려준다. */
    updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
    /** 지금 Vault 폴더를 탐색기로 연다. */
    revealVault(): Promise<void>;
    /** 폴더 고르기 창. DevNote Vault 가 아니면 새로 만들지 묻는다. 그만두면 null. */
    pickVaultFolder(): Promise<string | null>;
    /** 그 폴더를 Vault 로 열고 창을 새로 읽는다. 먼저 저장할 것을 흘려보내고 부른다. */
    switchVault(folder: string): Promise<void>;
    about(): Promise<AboutInfo>;
    /** DevNote 와 함께 쓴 오픈소스의 라이선스. 빌드에 없으면(빌드 전 개발 실행) null */
    licenses(): Promise<LicenseBundle | null>;
    startup(): Promise<StartupState>;
    pickFolder(defaultPath: string): Promise<PickedFolder | null>;
    /** 이 화면의 언어. 화면이 떠 있는 동안 바뀌지 않는다(바꾸면 창을 다시 읽는다) */
    readonly locale: Locale;
    takeWhatsNew(): Promise<VersionNotes | null>;
    currentReleaseNotes(): Promise<VersionNotes | null>;
    /** 설정 창을 연다. 분류를 주면 그 분류를 보인다. 이미 열려 있으면 앞으로 가져온다 */
    openSettings(section?: SettingsSection): Promise<void>;
    /** 설정 창에서 노트 창에 일을 맡긴다 */
    askNoteWindow(request: NoteWindowRequest): Promise<void>;
    /** 다른 창에서 설정을 바꾸면 불린다. 등록 해제 함수를 돌려준다 */
    onSettingsChanged(listener: () => void): () => void;
    /** 노트 창이 설정 창의 맡김을 받는다. 등록 해제 함수를 돌려준다 */
    onNoteWindowRequest(listener: (request: NoteWindowRequest) => void): () => void;
    /** 설정 창이 보일 분류를 받는다. 등록 해제 함수를 돌려준다 */
    onShowSettingsSection(listener: (section: SettingsSection) => void): () => void;
  };
  readonly update: {
    state(): Promise<UpdateState>;
    check(): Promise<void>;
    install(): Promise<void>;
    onChanged(listener: (state: UpdateState) => void): () => void;
  };
  readonly vault: {
    info(): Promise<VaultInfo>;
    tree(): Promise<TreeCategoryNode>;
    readNote(categoryPath: string, fileName: string): Promise<string>;
    /** 탐색기를 열어 노트(fileName)나 폴더(fileName 이 null)를 골라 둔 채 보인다 */
    reveal(categoryPath: string, fileName: string | null): Promise<void>;
    saveNote(
      categoryPath: string,
      fileName: string,
      html: string,
      author?: ChangeAuthor,
    ): Promise<SaveNoteReply>;
    /** 편집기가 저장한다. expected 는 편집기가 마지막으로 읽거나 쓴 파일 내용이다 */
    saveEditedNote(categoryPath: string, fileName: string, html: string, expected: string): Promise<EditedNoteSaveReply>;
    /** 다른 노트의 headingIndex 번째 제목(글자가 headingText)에 ID 를 주고 돌려준다. 수정일·버전 기록은 그대로. 줄 수 없으면 null */
    assignHeadingId(categoryPath: string, fileName: string, headingIndex: number, headingText: string): Promise<string | null>;
    createNote(
      categoryPath: string,
      title: string,
      author?: ChangeAuthor,
    ): Promise<CreateNoteReply>;
    /** 노트를 toCategoryPath 에 복사한다. 같은 카테고리면 제목에 "(사본)" */
    copyNote(fromCategoryPath: string, fileName: string, toCategoryPath: string): Promise<CreateNoteReply>;
    renameNote(
      categoryPath: string,
      fileName: string,
      title: string,
    ): Promise<SaveReply>;
    moveNote(
      fromCategoryPath: string,
      fileName: string,
      toCategoryPath: string,
    ): Promise<MoveNoteReply>;
    /** 앱 휴지통으로 옮긴다 */
    trashNote(categoryPath: string, fileName: string): Promise<TrashEntrySummary>;
    createCategory(parentPath: string, title: string): Promise<CreateCategoryReply>;
    /** 표시명과 폴더명을 함께 바꾼다. 경로가 바뀐다 */
    renameCategory(categoryPath: string, title: string): Promise<MoveCategoryReply>;
    /** 자기 자신이나 하위로 옮기면 거부한다. */
    moveCategory(categoryPath: string, toParentPath: string): Promise<MoveCategoryReply>;
    trashCategory(categoryPath: string): Promise<TrashEntrySummary>;
    /** 폴더 안 보이는 순서. 폴더명·노트 파일명을 섞은 목록 */
    setChildOrder(categoryPath: string, order: readonly string[]): Promise<void>;
    /** 폴더를 AI 에게 숨기거나 보인다. 안의 노트와 하위 폴더도 따른다 */
    setFolderAiHidden(categoryPath: string, hidden: boolean): Promise<void>;
    /** 폴더 노트를 만든다(제목은 폴더 이름). 이미 있으면 그것 */
    createFolderNote(categoryPath: string): Promise<CreateNoteReply>;
    /** 폴더 노트를 휴지통으로 보내고 지정을 푼다. 휴지통에 넣은 항목(되살리면 다시 폴더 노트가 된다). 지정만 풀었으면 null */
    removeFolderNote(categoryPath: string): Promise<TrashEntrySummary | null>;
    /** 노트 버전 목록. 새것이 앞 */
    versions(noteId: string): Promise<readonly NoteVersionSummary[]>;
    /** 버전의 노트 파일 내용 */
    readVersion(noteId: string, versionId: string): Promise<string>;
    /** 버전이 담은 그림 장면. 장면을 남기지 않은 버전이면 빈 목록 */
    versionScenes(noteId: string, versionId: string): Promise<readonly VersionSceneSummary[]>;
    /** 버전의 장면 가운데 지금 그림과 다른 것 */
    changedVersionScenes(noteId: string, versionId: string): Promise<readonly VersionSceneSummary[]>;
    /** 지금 상태를 버전으로 남기고 그 버전의 본문과 이미지 편집으로 바꾼다. 제목은 지금 것. composites 는 그림 ID → 되돌릴 장면의 합성 그림 */
    restoreVersion(categoryPath: string, fileName: string, versionId: string, composites: Readonly<Record<string, Uint8Array>>): Promise<SaveNoteReply>;
    trashEntries(): Promise<readonly TrashEntrySummary[]>;
    restoreTrash(id: string): Promise<RestoredTrashItem>;
    /** 영구히 지운다 */
    deleteTrash(id: string): Promise<void>;
    /** PNG 바이트를 새 이미지 폴더에 넣는다. PNG 가 아니면 거부한다. */
    importImage(png: Uint8Array): Promise<ImportImageReply>;
    /** 빈 캔버스(흰 원본)를 새 이미지 폴더에 만든다 */
    createCanvas(): Promise<ImportImageReply>;
    /**
     * 이미지 편집을 시작한다. 같은 이미지를 가리키는 블록이 따로 있으면 사본의 ID 를 돌려준다.
     * referencesInNote 는 지금 편집기 문서 안에서 이 이미지를 가리키는 블록 수다(저장 전일 수 있다).
     */
    beginImageEdit(
      imageId: string,
      note: { readonly categoryPath: string; readonly fileName: string },
      referencesInNote: number,
    ): Promise<{ readonly imageId: string; readonly scene: Scene }>;
    /** pictures: 이번에 넣은 그림(이미지 폴더에 아직 없는 것). 장면의 그림 요소가 ID 로 가리킨다. note: 그림을 보이는 노트(버전 기록에 남긴다) */
    saveImageEdit(
      imageId: string,
      scene: Scene,
      compositePng: Uint8Array,
      pictures: readonly ScenePicture[],
      note: { readonly categoryPath: string; readonly fileName: string } | null,
    ): Promise<void>;
    readScene(imageId: string): Promise<Scene>;
    /** 지워진 composite.png 를 원본과 장면으로 다시 그려 넣는다. */
    restoreComposite(imageId: string, compositePng: Uint8Array): Promise<void>;
    /** 그림을 원래 크기로 OS 클립보드에 넣는다. composite 는 표시를 올린 결과, original 은 편집 전 원본 */
    copyImage(imageId: string, source: ImageCopySource): Promise<void>;
    appearance(): Promise<VaultAppearance>;
    updateAppearance(patch: Partial<VaultAppearance>): Promise<VaultAppearance>;
    /** 즐겨찾기 노트 ID, 목록 순서대로 */
    favorites(): Promise<readonly string[]>;
    /** 목록을 통째로 바꾸고 정리된 목록을 돌려준다 */
    updateFavorites(noteIds: readonly string[]): Promise<readonly string[]>;
    /** 등록 해제 함수를 돌려준다. */
    onExternalChange(listener: (changes: readonly ExternalChange[]) => void): () => void;
    /** 밖(AI 등)에서 표시를 고친 그림들. 등록 해제 함수를 돌려준다. */
    onExternalImageChange(listener: (imageIds: readonly string[]) => void): () => void;
  };
  readonly search: {
    /** 검색어 문법: 띄어 쓴 낱말은 모두(AND), "…" 는 이어진 문구, 맨 앞 제목:·코드:·캡션: 은 그 칸만. */
    query(input: string, options?: SearchOptions): Promise<readonly SearchHit[]>;
    /** 이 노트를 가리키는 노트들 */
    backlinks(noteId: string): Promise<readonly LinkedNote[]>;
    /** 그 노트의 제목 ID. 노트가 색인에 없으면 null. 다른 노트의 제목 링크가 깨졌는지 본다 */
    headingIds(noteId: string): Promise<readonly string[] | null>;
    /** 색인을 비우고 다시 만든다 */
    rebuild(): Promise<void>;
    /** 저장 형식에 맞지 않아 읽기 전용으로 열리는 노트들(색인이 노트를 읽을 때 검사한 것) */
    unreadable(): Promise<readonly UnreadableNote[]>;
    /** 등록 해제 함수를 돌려준다. */
    onUpdated(listener: () => void): () => void;
  };
  readonly export: {
    /** 저장 창을 띄워 내보낼 파일 경로를 받는다. 그만두면 null. 받은 경로로만 쓸 수 있다 */
    pickTarget(format: ExportFormat, title: string): Promise<string | null>;
    /** 단일 HTML 또는 PDF */
    document(path: string, request: ExportDocumentRequest): Promise<ExportReport>;
    /** 마크다운 파일과 이미지 폴더 */
    markdown(path: string, request: MarkdownExportRequest): Promise<ExportReport>;
    /** 내보낸 파일을 탐색기에서 고른 채 연다 */
    reveal(path: string): Promise<void>;
  };
  readonly clipboard: {
    /** PNG 를 OS 클립보드에 그림으로 넣는다 */
    writePng(png: Uint8Array): Promise<void>;
    /** 다이어그램을 그림으로 바꿀 때 SVG 에 넣을 @font-face. text 의 글자만 담는다 */
    diagramFontCss(text: string): Promise<string>;
  };
  readonly aiTools: {
    /** Claude Code 는 상태 확인에 1~2초 걸린다(등록되어 있으면 서버를 한 번 띄워 본다) */
    info(id: AiToolId): Promise<AiToolInfo>;
    connect(id: AiToolId): Promise<AiToolInfo>;
    disconnect(id: AiToolId): Promise<AiToolInfo>;
    /** [직접 하기]에 보일 명령과 설정. 상태 확인을 기다리지 않는다 */
    manual(id: AiToolId): Promise<AiToolManual>;
    /** 설정 파일이 든 폴더를 탐색기에서 연다(파일이 있으면 고른 채) */
    revealConfig(id: AiToolId | OtherAiToolId): Promise<void>;
    /** "다른 AI 도구" 줄의 도구별 [직접 하기] */
    otherTools(): Promise<Record<OtherAiToolId, OtherAiToolGuide>>;
  };
  readonly files: {
    /** 파일 링크마다 있는지·폴더인지. 공유 드라이브 경로는 보지 않는다 */
    inspect(dataFiles: readonly string[]): Promise<Record<string, FileLinkState>>;
    /** 허용 목록의 종류와 폴더는 바로 연다. 그 밖은 confirmed 일 때만 연다 */
    open(dataFile: string, confirmed: boolean): Promise<FileOpenOutcome>;
    /** 파일 탐색기에서 그 파일을 고른 채 연다. 없으면 false */
    reveal(dataFile: string): Promise<boolean>;
    /** OS 파일 선택 창. 고른 파일의 경로, 그만두면 null */
    pick(): Promise<string | null>;
    /** 끌어다 놓은 파일의 OS 경로. 없으면 빈 글자 */
    pathOf(file: File): string;
  };
  /** 창 없는 일 화면만 쓴다 */
  readonly job: {
    exportRequest(): Promise<ExportJobRequest>;
    marksRequest(): Promise<MarksViewRequest>;
    done(result: AppJobResult): Promise<void>;
  };
}
