import { join } from "node:path";
import { NOTES_FOLDER, splitCategoryPath } from "@shared/vault-model/index.js";

export const NOTE_EXTENSION = ".html";
export const CATEGORY_META_FILE = "_category.json";
export const VAULT_CONFIG_FILE = "vault.json";

/** Vault 안의 고정 위치들. 경로 계산은 전부 여기를 거친다. */
export interface VaultLayout {
  readonly root: string;
  readonly notes: string;
  readonly assets: string;
  /** 검색 색인. 파생물이라 지워도 열 때 다시 만든다. */
  readonly searchIndex: string;
  /** 되돌리기 기록. git 형식이지만 이름이 .git 이 아니다. */
  readonly history: string;
  readonly configFile: string;
}

export function layoutOf(root: string): VaultLayout {
  return {
    root,
    notes: join(root, NOTES_FOLDER),
    assets: join(root, "assets"),
    searchIndex: join(root, ".devnote", "search.sqlite"),
    history: join(root, ".devnote", "history"),
    configFile: join(root, VAULT_CONFIG_FILE),
  };
}

/** 카테고리 경로("개발환경-구축/심화")를 실제 폴더 경로로 바꾼다. */
export function categoryDirectory(layout: VaultLayout, categoryPath: string): string {
  return join(layout.notes, ...splitCategoryPath(categoryPath));
}

export function categoryMetaFile(layout: VaultLayout, categoryPath: string): string {
  return join(categoryDirectory(layout, categoryPath), CATEGORY_META_FILE);
}

export function noteFile(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
): string {
  return join(categoryDirectory(layout, categoryPath), fileName);
}

export function assetDirectory(layout: VaultLayout, imageId: string): string {
  return join(layout.assets, imageId);
}

export function isNoteFileName(fileName: string): boolean {
  return fileName.endsWith(NOTE_EXTENSION) && !fileName.startsWith("_");
}

export function noteFileNameOf(segment: string): string {
  return `${segment}${NOTE_EXTENSION}`;
}

export function segmentOfNoteFileName(fileName: string): string {
  return fileName.slice(0, -NOTE_EXTENSION.length);
}
