/**
 * 업데이트 상태(설계서 13절). main 의 update-service 가 정하고 설정 "정보" 와 상태바가 보인다.
 * - unsupported: 개발 실행·시험처럼 설치본이 아니라 확인하지 않는다
 * - ready: 새 판을 받아 두었다. installer 가 있으면(macOS) 그 dmg 를 열어 사용자가 끌어 놓는다.
 *   deferred: 지난번에 끌 때 AI 도구가 DevNote 를 쓰고 있어 설치를 미뤘다(Windows)
 * - available: macOS 에서 dmg 를 받지 못했다. [받기] 로 다시 받거나 릴리스 페이지에서 받는다
 * - handoff: macOS 설치 파일을 열었다. 사용자가 응용 프로그램 폴더로 끌어 놓는다
 */
export type UpdateState =
  | { readonly kind: "unsupported" }
  | { readonly kind: "idle" }
  | { readonly kind: "checking" }
  | { readonly kind: "latest" }
  | { readonly kind: "downloading"; readonly version: string; readonly percent: number }
  /** needsPassword: 설치할 때 OS 가 관리자 비밀번호를 묻는다(Linux deb) */
  | { readonly kind: "ready"; readonly version: string; readonly needsPassword: boolean; readonly installer: string | null; readonly deferred: boolean }
  | { readonly kind: "available"; readonly version: string; readonly url: string }
  | { readonly kind: "handoff"; readonly version: string; readonly path: string }
  | { readonly kind: "error"; readonly message: string };

/** 앱 정보. 정보 화면 머리 */
export interface AboutInfo {
  readonly version: string;
  /** "Windows" · "macOS" · "Linux" */
  readonly platform: string;
}
