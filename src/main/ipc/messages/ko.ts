import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  notExportFormat: "내보내기 형식이 아니다",
  unopenableUrl: "열 수 없는 주소입니다",
  queryNotString: "검색어가 글자가 아니다",
  noteIdNotString: "노트 ID 가 글자가 아니다",
  notImageId: (value) => `이미지 ID 가 아니다: ${value}`,
  notInVault: "Vault 안의 노트나 폴더가 아닙니다",
  notFileLink: "파일 링크 경로가 아니다",
  orderNotNames: "순서가 이름 목록이 아니다",
  unreadableImage: "그림을 읽지 못했습니다",
  notPngBytes: "PNG 바이트가 아니다",
};
