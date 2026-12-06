import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  saveDialogTitle: "내보내기",
  defaultFileName: "내보내기",
  htmlFileType: "HTML 문서",
  pdfFileType: "PDF 문서",
  markdownFileType: "마크다운",
  notChosenInSaveDialog: "저장 창에서 고른 곳이 아니다",
  untitled: "제목 없음",
  tableOfContents: "목차",
  copied: "복사됨",
};
