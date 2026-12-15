import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  sectionTitle: "즐겨찾기",
  listLabel: "즐겨찾기 노트",
  addFavorite: "즐겨찾기 추가",
  removeFavorite: "즐겨찾기 해제",
  removeFavorites: (count) => (count > 1 ? `즐겨찾기 ${count}개 해제` : "즐겨찾기 해제"),
  removeAll: "모두 해제",
  removedAll: (count) => `즐겨찾기 ${count}개를 해제했습니다`,
  undo: "되돌리기",
  revealInTree: "트리에서 보기",
  addOpenNoteCommand: "열린 노트 즐겨찾기 추가",
  removeOpenNoteCommand: "열린 노트 즐겨찾기 해제",
  saveFailed: "즐겨찾기를 저장하지 못했습니다",
};
