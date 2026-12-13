import type { Locale } from "./i18n/locales.js";

/** 앱 밖으로 나가는 주소. 정보 화면·README 가 같은 곳을 가리킨다 */
export const REPOSITORY_URL = "https://github.com/joeteo/devnote";
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
export const RELEASES_URL = `${REPOSITORY_URL}/releases`;

/** 소개 사이트. 영어는 맨 위, 한국어는 /ko 아래에 같은 경로로 있다 */
export const SITE_URL = "https://devnote-app.pages.dev";

/** 사이트 페이지 주소를 앱 언어로. path 는 "/" 로 시작한다 */
export function sitePageUrl(locale: Locale, path: string): string {
  return `${SITE_URL}${locale === "ko" ? "/ko" : ""}${path}`;
}
