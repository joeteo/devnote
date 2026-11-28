import { contextBridge, ipcRenderer } from "electron";
import {
  VAULT_CHANNEL,
  VAULT_EVENT,
  type ChangeAuthor,
  type DevNoteApi,
  type ExternalChange,
} from "@shared/ipc/contract.js";

const api: DevNoteApi = {
  version: "0.0.1",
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
