import type { Translation } from "@shared/i18n/index.js";
import { withObjectParticle } from "@shared/i18n/korean.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  rootFolderTitle: "전체",
  copyTitle: (title) => `${title} (사본)`,
  vaultTooNew: "이 Vault는 더 새 버전의 DevNote로 저장됐습니다. DevNote를 업데이트한 뒤 여세요.",
  missingUpgradeStep: (version) => `Vault 형식 ${withObjectParticle(String(version))} 바꾸는 단계가 없습니다`,
  unreadableMeta: "메타를 읽을 수 없다",
  moveFolderIntoItself: "폴더를 자기 자신이나 하위 폴더로 옮길 수 없습니다",
  notTrashEntry: (id) => `휴지통 항목이 아니다: ${id}`,
  trashEntryMissing: "휴지통에 없는 항목입니다",
  cannotTrashRoot: "최상위는 지울 수 없습니다",
  cannotRenameRoot: "최상위는 이름을 바꿀 수 없습니다",
  cannotHideRoot: "최상위는 AI에게 숨길 수 없습니다",
  invalidScene: (reason) => `장면이 형식에 맞지 않는다: ${reason}`,
  noteUnreadable: "노트를 읽지 못했습니다",
  versionUnreadable: "버전을 읽지 못했습니다",
  notNoteId: (value) => `노트 ID 가 아니다: ${value}`,
  notVersionName: (value) => `버전 이름이 아니다: ${value}`,
  notPngImage: "PNG 이미지가 아니다",
  unreadableScene: (reason) => `scene.json 을 읽을 수 없다: ${reason}`,
};
