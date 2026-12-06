import { uiText } from "./messages/index.js";

/** 화면이 OS 마다 다르게 적는 것(설계서 13절) */

export const IS_MAC = navigator.userAgent.includes("Macintosh");

/** 폴더를 OS 파일 관리자에서 여는 메뉴·단추 이름 */
export function revealLabel(): string {
  const text = uiText();
  return IS_MAC ? text.revealInFinder : text.showInExplorer;
}
