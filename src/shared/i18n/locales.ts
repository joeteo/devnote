/**
 * 앱이 지원하는 화면 언어. 언어를 더하려면 여기에 넣고, 기능 폴더마다 messages/<언어>.ts 를 더한다
 * (빠진 묶음은 타입 검사가 짚는다).
 */
export const LOCALES = ["en", "ko"] as const;

export type Locale = (typeof LOCALES)[number];

/** 원본 언어. 메시지 묶음의 항목·인자는 이 언어가 정하고, 언어가 정해지지 않은 곳(MCP 등)은 이 언어로 말한다 */
export const SOURCE_LOCALE: Locale = "en";

/** 언어 고르기에 보이는 이름. 그 언어로 적는다 */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  en: "English",
  ko: "한국어",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** OS·브라우저 언어 태그("ko-KR", "en-US")들에서 처음 맞는 지원 언어. 없으면 원본 언어 */
export function matchLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const language = tag.toLowerCase().split(/[-_]/)[0];
    if (isLocale(language)) return language;
  }
  return SOURCE_LOCALE;
}
