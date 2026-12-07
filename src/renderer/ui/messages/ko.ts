import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  revealInFinder: "Finder에서 보기",
  showInExplorer: "탐색기에서 보기",
  searchList: (label) => `${label} 찾기`,
  searchPlaceholder: "찾기",
  noMatchingItems: "맞는 항목이 없습니다.",
  quitTitle: "DevNote 를 종료할까요?",
  cancel: "취소",
  quit: "종료",
};
