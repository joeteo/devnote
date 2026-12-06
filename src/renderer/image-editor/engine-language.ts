import { activeLocale, type Locale } from "@shared/i18n/index.js";

/** 엔진(Excalidraw)의 언어 코드. 엔진이 그리는 메뉴·안내도 화면 언어를 따른다 */
const ENGINE_LANGUAGE_CODES: Readonly<Record<Locale, string>> = {
  en: "en",
  ko: "ko-KR",
};

export function engineLanguageCode(): string {
  return ENGINE_LANGUAGE_CODES[activeLocale()];
}
