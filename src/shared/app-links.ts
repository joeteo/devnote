/** 앱 밖으로 나가는 주소. 정보 화면·README 가 같은 곳을 가리킨다 */
export const REPOSITORY_URL = "https://github.com/joeteo/devnote";
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
export const RELEASES_URL = `${REPOSITORY_URL}/releases`;
/** 의견 보내기 폼. 앱 버전·OS 를 채운 주소를 만든다. 폼이 생기기 전에는 null — 정보 화면이 단추를 숨긴다 */
export const feedbackFormUrl: ((version: string, platform: string) => string) | null = null;
