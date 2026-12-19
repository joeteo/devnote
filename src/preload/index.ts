import { contextBridge, ipcRenderer, webUtils } from "electron";
import {
  APP_CHANNEL,
  APP_EVENT,
  AI_TOOLS_CHANNEL,
  CLIPBOARD_CHANNEL,
  EXPORT_CHANNEL,
  FILE_CHANNEL,
  JOB_CHANNEL,
  UPDATE_CHANNEL,
  UPDATE_EVENT,
  SEARCH_CHANNEL,
  SEARCH_EVENT,
  VAULT_CHANNEL,
  VAULT_EVENT,
  type ChangeAuthor,
  type DevNoteApi,
  type ExternalChange,
} from "@shared/ipc/contract.js";

let vaultOpened: Promise<unknown> | null = null;

/** Vault 를 여는 동안 화면이 먼저 뜬다. Vault·검색·내보내기 채널은 열기가 끝난 뒤 부른다(설계서 12.2절) */
function invokeAfterVaultOpens(channel: string, ...args: unknown[]): Promise<never> {
  vaultOpened ??= ipcRenderer.invoke(APP_CHANNEL.vaultOpened);
  return vaultOpened.then(() => ipcRenderer.invoke(channel, ...args) as Promise<never>);
}

const beforeCloseListeners = new Set<() => Promise<boolean>>();

/** 듣는 쪽 하나라도 false 면 닫지 않는다. 오류는 닫기를 막지 않는다. */
async function askListeners(): Promise<boolean> {
  const answers = await Promise.allSettled([...beforeCloseListeners].map((listener) => listener()));
  return answers.every((answer) => answer.status === "rejected" || answer.value);
}

ipcRenderer.on(APP_EVENT.beforeClose, () => {
  void ipcRenderer.invoke(APP_CHANNEL.closeHold);
  void askListeners().then((proceed) => ipcRenderer.invoke(APP_CHANNEL.readyToClose, proceed));
});

const api: DevNoteApi = {
  version: "0.0.1",
  app: {
    onBeforeClose(listener) {
      beforeCloseListeners.add(listener);
      return () => {
        beforeCloseListeners.delete(listener);
      };
    },
    onOpenNoteRequested(listener) {
      const handler = (): void => listener();
      ipcRenderer.on(APP_EVENT.openNoteRequested, handler);
      return () => {
        ipcRenderer.removeListener(APP_EVENT.openNoteRequested, handler);
      };
    },
    takeOpenNoteRequest: () => ipcRenderer.invoke(APP_CHANNEL.takeOpenNoteRequest),
    openExternal: (url) => ipcRenderer.invoke(APP_CHANNEL.openExternal, url),
    settings: () => ipcRenderer.invoke(APP_CHANNEL.settings),
    updateSettings: (patch) => ipcRenderer.invoke(APP_CHANNEL.updateSettings, patch),
    revealVault: () => ipcRenderer.invoke(APP_CHANNEL.revealVault),
    pickVaultFolder: () => ipcRenderer.invoke(APP_CHANNEL.pickVaultFolder),
    switchVault: (folder) => ipcRenderer.invoke(APP_CHANNEL.switchVault, folder),
    about: () => ipcRenderer.invoke(APP_CHANNEL.about),
    licenses: () => ipcRenderer.invoke(APP_CHANNEL.licenses),
    startup: () => ipcRenderer.invoke(APP_CHANNEL.startup),
    pickFolder: (defaultPath) => ipcRenderer.invoke(APP_CHANNEL.pickFolder, defaultPath),
    locale: ipcRenderer.sendSync(APP_CHANNEL.locale) as DevNoteApi["app"]["locale"],
    takeWhatsNew: () => ipcRenderer.invoke(APP_CHANNEL.takeWhatsNew),
    currentReleaseNotes: () => ipcRenderer.invoke(APP_CHANNEL.currentReleaseNotes),
    openSettings: (section) => ipcRenderer.invoke(APP_CHANNEL.openSettings, section),
    askNoteWindow: (request) => ipcRenderer.invoke(APP_CHANNEL.askNoteWindow, request),
    onSettingsChanged(listener) {
      const handler = (): void => listener();
      ipcRenderer.on(APP_EVENT.settingsChanged, handler);
      return () => {
        ipcRenderer.removeListener(APP_EVENT.settingsChanged, handler);
      };
    },
    onNoteWindowRequest(listener) {
      const handler = (_event: unknown, request: Parameters<typeof listener>[0]): void => listener(request);
      ipcRenderer.on(APP_EVENT.noteWindowRequest, handler);
      return () => {
        ipcRenderer.removeListener(APP_EVENT.noteWindowRequest, handler);
      };
    },
    onShowSettingsSection(listener) {
      const handler = (_event: unknown, section: Parameters<typeof listener>[0]): void => listener(section);
      ipcRenderer.on(APP_EVENT.showSettingsSection, handler);
      return () => {
        ipcRenderer.removeListener(APP_EVENT.showSettingsSection, handler);
      };
    },
  },
  update: {
    state: () => ipcRenderer.invoke(UPDATE_CHANNEL.state),
    check: () => ipcRenderer.invoke(UPDATE_CHANNEL.check),
    install: () => ipcRenderer.invoke(UPDATE_CHANNEL.install),
    onChanged(listener) {
      const handler = (_event: unknown, state: Parameters<typeof listener>[0]): void => listener(state);
      ipcRenderer.on(UPDATE_EVENT.changed, handler);
      return () => {
        ipcRenderer.off(UPDATE_EVENT.changed, handler);
      };
    },
  },
  vault: {
    info: () => invokeAfterVaultOpens(VAULT_CHANNEL.info),
    tree: () => invokeAfterVaultOpens(VAULT_CHANNEL.tree),
    readNote: (categoryPath, fileName) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.readNote, categoryPath, fileName),
    reveal: (categoryPath, fileName) => invokeAfterVaultOpens(VAULT_CHANNEL.reveal, categoryPath, fileName),
    saveNote: (categoryPath, fileName, html, author: ChangeAuthor = "user") =>
      invokeAfterVaultOpens(VAULT_CHANNEL.saveNote, categoryPath, fileName, html, author),
    saveEditedNote: (categoryPath, fileName, html, expected) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.saveEditedNote, categoryPath, fileName, html, expected),
    assignHeadingId: (categoryPath, fileName, headingIndex, headingText) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.assignHeadingId, categoryPath, fileName, headingIndex, headingText),
    createNote: (categoryPath, title, author: ChangeAuthor = "user") =>
      invokeAfterVaultOpens(VAULT_CHANNEL.createNote, categoryPath, title, author),
    copyNote: (fromCategoryPath, fileName, toCategoryPath) => invokeAfterVaultOpens(VAULT_CHANNEL.copyNote, fromCategoryPath, fileName, toCategoryPath),
    renameNote: (categoryPath, fileName, title) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.renameNote, categoryPath, fileName, title),
    moveNote: (fromCategoryPath, fileName, toCategoryPath) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.moveNote, fromCategoryPath, fileName, toCategoryPath),
    trashNote: (categoryPath, fileName) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.trashNote, categoryPath, fileName),
    createCategory: (parentPath, title) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.createCategory, parentPath, title),
    renameCategory: (categoryPath, title) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.renameCategory, categoryPath, title),
    moveCategory: (categoryPath, toParentPath) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.moveCategory, categoryPath, toParentPath),
    trashCategory: (categoryPath) => invokeAfterVaultOpens(VAULT_CHANNEL.trashCategory, categoryPath),
    setChildOrder: (categoryPath, order) => invokeAfterVaultOpens(VAULT_CHANNEL.setChildOrder, categoryPath, order),
    setFolderAiHidden: (categoryPath, hidden) => invokeAfterVaultOpens(VAULT_CHANNEL.setFolderAiHidden, categoryPath, hidden),
    createFolderNote: (categoryPath) => invokeAfterVaultOpens(VAULT_CHANNEL.createFolderNote, categoryPath),
    removeFolderNote: (categoryPath) => invokeAfterVaultOpens(VAULT_CHANNEL.removeFolderNote, categoryPath),
    versions: (noteId) => invokeAfterVaultOpens(VAULT_CHANNEL.versions, noteId),
    readVersion: (noteId, versionId) => invokeAfterVaultOpens(VAULT_CHANNEL.readVersion, noteId, versionId),
    versionScenes: (noteId, versionId) => invokeAfterVaultOpens(VAULT_CHANNEL.versionScenes, noteId, versionId),
    changedVersionScenes: (noteId, versionId) => invokeAfterVaultOpens(VAULT_CHANNEL.changedVersionScenes, noteId, versionId),
    restoreVersion: (categoryPath, fileName, versionId, composites) => invokeAfterVaultOpens(VAULT_CHANNEL.restoreVersion, categoryPath, fileName, versionId, composites),
    trashEntries: () => invokeAfterVaultOpens(VAULT_CHANNEL.trashEntries),
    restoreTrash: (id) => invokeAfterVaultOpens(VAULT_CHANNEL.restoreTrash, id),
    deleteTrash: (id) => invokeAfterVaultOpens(VAULT_CHANNEL.deleteTrash, id),
    importImage: (png) => invokeAfterVaultOpens(VAULT_CHANNEL.importImage, png),
    createCanvas: () => invokeAfterVaultOpens(VAULT_CHANNEL.createCanvas),
    beginImageEdit: (imageId, note, referencesInNote) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.beginImageEdit, imageId, note, referencesInNote),
    appearance: () => invokeAfterVaultOpens(VAULT_CHANNEL.appearance),
    updateAppearance: (patch) => invokeAfterVaultOpens(VAULT_CHANNEL.updateAppearance, patch),
    favorites: () => invokeAfterVaultOpens(VAULT_CHANNEL.favorites),
    updateFavorites: (noteIds) => invokeAfterVaultOpens(VAULT_CHANNEL.updateFavorites, noteIds),
    readScene: (imageId) => invokeAfterVaultOpens(VAULT_CHANNEL.readScene, imageId),
    restoreComposite: (imageId, compositePng) => invokeAfterVaultOpens(VAULT_CHANNEL.restoreComposite, imageId, compositePng),
    copyImage: (imageId, source) => invokeAfterVaultOpens(VAULT_CHANNEL.copyImage, imageId, source),
    saveImageEdit: (imageId, scene, compositePng, pictures, note) =>
      invokeAfterVaultOpens(VAULT_CHANNEL.saveImageEdit, imageId, scene, compositePng, pictures, note),

    onExternalChange(listener: (changes: readonly ExternalChange[]) => void) {
      const handler = (_event: unknown, changes: readonly ExternalChange[]): void => {
        listener(changes);
      };
      ipcRenderer.on(VAULT_EVENT.externalChange, handler);
      return () => {
        ipcRenderer.off(VAULT_EVENT.externalChange, handler);
      };
    },

    onExternalImageChange(listener: (imageIds: readonly string[]) => void) {
      const handler = (_event: unknown, imageIds: readonly string[]): void => {
        listener(imageIds);
      };
      ipcRenderer.on(VAULT_EVENT.externalImageChange, handler);
      return () => {
        ipcRenderer.off(VAULT_EVENT.externalImageChange, handler);
      };
    },
  },
  search: {
    query: (input, options) => invokeAfterVaultOpens(SEARCH_CHANNEL.query, input, options),
    backlinks: (noteId) => invokeAfterVaultOpens(SEARCH_CHANNEL.backlinks, noteId),
    headingIds: (noteId) => invokeAfterVaultOpens(SEARCH_CHANNEL.headingIds, noteId),
    rebuild: () => invokeAfterVaultOpens(SEARCH_CHANNEL.rebuild),
    unreadable: () => invokeAfterVaultOpens(SEARCH_CHANNEL.unreadable),
    onUpdated(listener) {
      const handler = (): void => listener();
      ipcRenderer.on(SEARCH_EVENT.updated, handler);
      return () => {
        ipcRenderer.off(SEARCH_EVENT.updated, handler);
      };
    },
  },
  export: {
    pickTarget: (format, title) => invokeAfterVaultOpens(EXPORT_CHANNEL.pickTarget, format, title),
    document: (path, request) => invokeAfterVaultOpens(EXPORT_CHANNEL.document, path, request),
    markdown: (path, request) => invokeAfterVaultOpens(EXPORT_CHANNEL.markdown, path, request),
    reveal: (path) => invokeAfterVaultOpens(EXPORT_CHANNEL.reveal, path),
  },
  clipboard: {
    writePng: (png) => ipcRenderer.invoke(CLIPBOARD_CHANNEL.writePng, png),
    diagramFontCss: (text) => ipcRenderer.invoke(CLIPBOARD_CHANNEL.diagramFontCss, text),
  },
  files: {
    inspect: (dataFiles) => invokeAfterVaultOpens(FILE_CHANNEL.inspect, dataFiles),
    open: (dataFile, confirmed) => invokeAfterVaultOpens(FILE_CHANNEL.open, dataFile, confirmed),
    reveal: (dataFile) => invokeAfterVaultOpens(FILE_CHANNEL.reveal, dataFile),
    pick: () => invokeAfterVaultOpens(FILE_CHANNEL.pick),
    pathOf: (file) => webUtils.getPathForFile(file),
  },
  aiTools: {
    info: (id) => ipcRenderer.invoke(AI_TOOLS_CHANNEL.info, id),
    connect: (id) => ipcRenderer.invoke(AI_TOOLS_CHANNEL.connect, id),
    disconnect: (id) => ipcRenderer.invoke(AI_TOOLS_CHANNEL.disconnect, id),
    manual: (id) => ipcRenderer.invoke(AI_TOOLS_CHANNEL.manual, id),
    revealConfig: (id) => ipcRenderer.invoke(AI_TOOLS_CHANNEL.revealConfig, id),
    otherTools: () => ipcRenderer.invoke(AI_TOOLS_CHANNEL.otherTools),
  },
  job: {
    exportRequest: () => ipcRenderer.invoke(JOB_CHANNEL.exportRequest),
    marksRequest: () => ipcRenderer.invoke(JOB_CHANNEL.marksRequest),
    done: (result) => ipcRenderer.invoke(JOB_CHANNEL.done, result),
  },
};

contextBridge.exposeInMainWorld("devnote", api);
