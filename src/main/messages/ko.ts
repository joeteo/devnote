import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  editMenu: "편집",
  undo: "실행 취소",
  redo: "다시 실행",
  cut: "잘라내기",
  copy: "복사",
  paste: "붙여넣기",
  pasteAsPlainText: "서식 없이 붙여넣기",
  selectAll: "모두 선택",

  chooseVaultFolderTitle: "Vault로 쓸 폴더",
  newVaultLocationTitle: "새 Vault 위치",
  createVaultConfirm: "이 폴더에 새 Vault를 만듭니다",
  createVaultButton: "새 Vault 만들기",
  cancelButton: "취소",
  notAFolder: "폴더가 아니다",
};
