import type { Locale } from "@shared/i18n/index.js";

/** 앱 밖으로 나가는 주소. 정보 화면·README 가 같은 곳을 가리킨다 */
export const REPOSITORY_URL = "https://github.com/joeteo/devnote";
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
export const RELEASES_URL = `${REPOSITORY_URL}/releases`;

/** 소개 사이트. 설정 > 사용법이 이 사이트의 기능 페이지를 띄운다 */
export const SITE_ORIGIN = "https://devnote-app.pages.dev";

/**
 * 앱 안 사용법으로 여는 기능 페이지 주소. page 는 사이트 기능 페이지 이름(없으면 첫 기능 페이지).
 * ?app 이면 사이트가 상단 메뉴·꼬리말을 숨긴다. 영어가 사이트 뿌리다
 */
export function helpPageUrl(locale: Locale, page: string | null = null): string {
  const prefix = locale === "en" ? "" : `/${locale}`;
  return `${SITE_ORIGIN}${prefix}/features/${page === null ? "" : `${page}/`}?app`;
}
