import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  imageUnreadable: "이미지를 읽지 못했습니다. PNG·JPEG 파일인지 확인해 주세요.",
  pictureUnreadable: (path) => `그림 파일을 읽지 못했습니다: ${path}`,
  exportTimedOut: "내보내기가 제시간에 끝나지 않았습니다",
  exportViewCrashed: (reason) => `내보내기 화면이 멈췄습니다(${reason})`,
  marksTimedOut: "표시 그리기가 제시간에 끝나지 않았습니다",
  marksViewCrashed: (reason) => `표시를 그리는 화면이 멈췄습니다(${reason})`,
};
