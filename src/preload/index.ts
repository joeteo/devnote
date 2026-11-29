import { contextBridge, ipcRenderer } from "electron";
import {
  APP_CHANNEL,
  APP_EVENT,
  VAULT_CHANNEL,
  VAULT_EVENT,
  type ChangeAuthor,
  type DevNoteApi,
  type ExternalChange,
} from "@shared/ipc/contract.js";

const beforeCloseListeners = new Set<() => Promise<void>>();

ipcRenderer.on(APP_EVENT.beforeClose, () => {
  void Promise.allSettled([...beforeCloseListeners].map((listener) => listener())).then(() =>
    ipcRenderer.invoke(APP_CHANNEL.readyToClose),
  );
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
  },
  vault: {
    info: () => ipcRenderer.invoke(VAULT_CHANNEL.info),
    tree: () => ipcRenderer.invoke(VAULT_CHANNEL.tree),
    readNote: (categoryPath, fileName) =>
      ipcRenderer.invoke(VAULT_CHANNEL.readNote, categoryPath, fileName),
    saveNote: (categoryPath, fileName, html, author: ChangeAuthor = "user") =>
      ipcRenderer.invoke(VAULT_CHANNEL.saveNote, categoryPath, fileName, html, author),
    createNote: (categoryPath, title, author: ChangeAuthor = "user") =>
      ipcRenderer.invoke(VAULT_CHANNEL.createNote, categoryPath, title, author),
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
    commits: (limit) => ipcRenderer.invoke(VAULT_CHANNEL.commits, limit),

    onExternalChange(listener: (changes: readonly ExternalChange[]) => void) {
      const handler = (_event: unknown, changes: readonly ExternalChange[]): void => {
        listener(changes);
      };
      ipcRenderer.on(VAULT_EVENT.externalChange, handler);
      return () => {
        ipcRenderer.off(VAULT_EVENT.externalChange, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld("devnote", api);
