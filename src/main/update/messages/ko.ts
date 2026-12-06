import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  installerDownloadFailed: (status) => `설치 파일을 받지 못했습니다(${status})`,
  installerOpenFailed: (reason) => `설치 파일을 열지 못했습니다: ${reason}`,
};
