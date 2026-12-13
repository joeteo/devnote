import type { Translation } from "@shared/i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  notInstalled: (tool) => `이 PC에서 ${tool} 설치를 찾지 못했습니다`,
  addFailed: "claude mcp add 가 실패했습니다",
  removeFailed: "claude mcp remove 가 실패했습니다",
  settingsUnreadable: "Claude Code 설정 파일 형식을 읽을 수 없습니다",
  allowListUnreadable: "Claude Code 설정의 permissions.allow 형식을 읽을 수 없습니다",
  settingsNotJson: (file) => `Claude Code 설정 파일이 올바른 JSON 이 아니라 고치지 않았습니다: ${file}`,
  configNotJson: (file) => `설정 파일이 올바른 JSON 이 아니라 고치지 않았습니다: ${file}`,
  mcpServersNotObject: (file) => `설정 파일의 mcpServers 가 객체가 아니라 고치지 않았습니다: ${file}`,
  configNotToml: (file) => `설정 파일이 올바른 TOML 이 아니라 고치지 않았습니다: ${file}`,
  codexOtherForm: (file) => `devnote 항목이 점 키나 인라인 표로 적혀 있어 고치지 않았습니다. 직접 고쳐야 합니다: ${file}`,
  codexCheckFailed: (file) => `고친 설정을 다시 읽어 보니 예상과 달라 파일을 고치지 않았습니다: ${file}`,
};
