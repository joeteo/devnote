import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  notInstalled: "Claude Code가 설치되어 있지 않습니다",
  addFailed: "claude mcp add 가 실패했습니다",
  removeFailed: "claude mcp remove 가 실패했습니다",
  settingsUnreadable: "Claude Code 설정 파일 형식을 읽을 수 없습니다",
  allowListUnreadable: "Claude Code 설정의 permissions.allow 형식을 읽을 수 없습니다",
  settingsNotJson: (file) => `Claude Code 설정 파일이 올바른 JSON 이 아니라 고치지 않았습니다: ${file}`,
};
