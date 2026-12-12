import { contextBridge, ipcRenderer } from "electron";
import {
  APP_CHANNEL,
  APP_EVENT,
  CLAUDE_CODE_CHANNEL,
  CLIPBOARD_CHANNEL,
  EXPORT_CHANNEL,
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
    info: () => ipcRenderer.invoke(VAULT_CHANNEL.info),
    tree: () => ipcRenderer.invoke(VAULT_CHANNEL.tree),
    readNote: (categoryPath, fileName) =>
      ipcRenderer.invoke(VAULT_CHANNEL.readNote, categoryPath, fileName),
    reveal: (categoryPath, fileName) => ipcRenderer.invoke(VAULT_CHANNEL.reveal, categoryPath, fileName),
    saveNote: (categoryPath, fileName, html, author: ChangeAuthor = "user") =>
      ipcRenderer.invoke(VAULT_CHANNEL.saveNote, categoryPath, fileName, html, author),
    saveEditedNote: (categoryPath, fileName, html, expected) =>
      ipcRenderer.invoke(VAULT_CHANNEL.saveEditedNote, categoryPath, fileName, html, expected),
    createNote: (categoryPath, title, author: ChangeAuthor = "user") =>
      ipcRenderer.invoke(VAULT_CHANNEL.createNote, categoryPath, title, author),
    copyNote: (fromCategoryPath, fileName, toCategoryPath) => ipcRenderer.invoke(VAULT_CHANNEL.copyNote, fromCategoryPath, fileName, toCategoryPath),
    renameNote: (categoryPath, fileName, title) =>
      ipcRenderer.invoke(VAULT_CHANNEL.renameNote, categoryPath, fileName, title),
    moveNote: (fromCategoryPath, fileName, toCategoryPath) =>
      ipcRenderer.invoke(VAULT_CHANNEL.moveNote, fromCategoryPath, fileName, toCategoryPath),
    trashNote: (categoryPath, fileName) =>
      ipcRenderer.invoke(VAULT_CHANNEL.trashNote, categoryPath, fileName),
    createCategory: (parentPath, title) =>
      ipcRenderer.invoke(VAULT_CHANNEL.createCategory, parentPath, title),
    renameCategory: (categoryPath, title) =>
      ipcRenderer.invoke(VAULT_CHANNEL.renameCategory, categoryPath, title),
    moveCategory: (categoryPath, toParentPath) =>
      ipcRenderer.invoke(VAULT_CHANNEL.moveCategory, categoryPath, toParentPath),
    trashCategory: (categoryPath) => ipcRenderer.invoke(VAULT_CHANNEL.trashCategory, categoryPath),
    setChildOrder: (categoryPath, order) => ipcRenderer.invoke(VAULT_CHANNEL.setChildOrder, categoryPath, order),
    createFolderNote: (categoryPath) => ipcRenderer.invoke(VAULT_CHANNEL.createFolderNote, categoryPath),
    removeFolderNote: (categoryPath) => ipcRenderer.invoke(VAULT_CHANNEL.removeFolderNote, categoryPath),
    versions: (noteId) => ipcRenderer.invoke(VAULT_CHANNEL.versions, noteId),
    readVersion: (noteId, versionId) => ipcRenderer.invoke(VAULT_CHANNEL.readVersion, noteId, versionId),
    restoreVersion: (categoryPath, fileName, versionId) => ipcRenderer.invoke(VAULT_CHANNEL.restoreVersion, categoryPath, fileName, versionId),
    trashEntries: () => ipcRenderer.invoke(VAULT_CHANNEL.trashEntries),
    restoreTrash: (id) => ipcRenderer.invoke(VAULT_CHANNEL.restoreTrash, id),
    deleteTrash: (id) => ipcRenderer.invoke(VAULT_CHANNEL.deleteTrash, id),
    importImage: (png) => ipcRenderer.invoke(VAULT_CHANNEL.importImage, png),
    createCanvas: () => ipcRenderer.invoke(VAULT_CHANNEL.createCanvas),
    beginImageEdit: (imageId, note, referencesInNote) =>
      ipcRenderer.invoke(VAULT_CHANNEL.beginImageEdit, imageId, note, referencesInNote),
    appearance: () => ipcRenderer.invoke(VAULT_CHANNEL.appearance),
    updateAppearance: (patch) => ipcRenderer.invoke(VAULT_CHANNEL.updateAppearance, patch),
    favorites: () => ipcRenderer.invoke(VAULT_CHANNEL.favorites),
    updateFavorites: (noteIds) => ipcRenderer.invoke(VAULT_CHANNEL.updateFavorites, noteIds),
    readScene: (imageId) => ipcRenderer.invoke(VAULT_CHANNEL.readScene, imageId),
    restoreComposite: (imageId, compositePng) => ipcRenderer.invoke(VAULT_CHANNEL.restoreComposite, imageId, compositePng),
    copyImage: (imageId) => ipcRenderer.invoke(VAULT_CHANNEL.copyImage, imageId),
    saveImageEdit: (imageId, scene, compositePng, pictures) =>
      ipcRenderer.invoke(VAULT_CHANNEL.saveImageEdit, imageId, scene, compositePng, pictures),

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
    query: (input, options) => ipcRenderer.invoke(SEARCH_CHANNEL.query, input, options),
    backlinks: (noteId) => ipcRenderer.invoke(SEARCH_CHANNEL.backlinks, noteId),
    rebuild: () => ipcRenderer.invoke(SEARCH_CHANNEL.rebuild),
    unreadable: () => ipcRenderer.invoke(SEARCH_CHANNEL.unreadable),
    onUpdated(listener) {
      const handler = (): void => listener();
      ipcRenderer.on(SEARCH_EVENT.updated, handler);
      return () => {
        ipcRenderer.off(SEARCH_EVENT.updated, handler);
      };
    },
  },
  export: {
    pickTarget: (format, title) => ipcRenderer.invoke(EXPORT_CHANNEL.pickTarget, format, title),
    document: (path, request) => ipcRenderer.invoke(EXPORT_CHANNEL.document, path, request),
    markdown: (path, request) => ipcRenderer.invoke(EXPORT_CHANNEL.markdown, path, request),
    reveal: (path) => ipcRenderer.invoke(EXPORT_CHANNEL.reveal, path),
  },
  clipboard: {
    writePng: (png) => ipcRenderer.invoke(CLIPBOARD_CHANNEL.writePng, png),
    diagramFontCss: (text) => ipcRenderer.invoke(CLIPBOARD_CHANNEL.diagramFontCss, text),
  },
  claudeCode: {
    info: () => ipcRenderer.invoke(CLAUDE_CODE_CHANNEL.info),
    connect: (autoApprove) => ipcRenderer.invoke(CLAUDE_CODE_CHANNEL.connect, autoApprove),
    disconnect: () => ipcRenderer.invoke(CLAUDE_CODE_CHANNEL.disconnect),
    setAutoApprove: (allowed) => ipcRenderer.invoke(CLAUDE_CODE_CHANNEL.setAutoApprove, allowed),
  },
  job: {
    exportRequest: () => ipcRenderer.invoke(JOB_CHANNEL.exportRequest),
    marksRequest: () => ipcRenderer.invoke(JOB_CHANNEL.marksRequest),
    done: (result) => ipcRenderer.invoke(JOB_CHANNEL.done, result),
  },
};

contextBridge.exposeInMainWorld("devnote", api);
