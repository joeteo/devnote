import { SOURCE_LOCALE, type Locale } from "./locales.js";

/**
 * 이 프로세스의 화면 언어. main 은 설정을 읽은 뒤, 화면은 첫 모듈(renderer/locale.ts)에서 정한다.
 * 화면은 언어가 바뀌면 창을 다시 읽으므로 한 화면이 떠 있는 동안 언어는 바뀌지 않는다.
 * 정하지 않은 프로세스(MCP 서버)는 원본 언어다.
 */
let active: Locale = SOURCE_LOCALE;

export function activeLocale(): Locale {
  return active;
}

export function setActiveLocale(locale: Locale): void {
  active = locale;
}
