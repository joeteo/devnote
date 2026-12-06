/**
 * 업데이트 상태(설계서 13절). main 의 update-service 가 정하고 설정 "정보" 와 상태바가 보인다.
 * - unsupported: 개발 실행·시험처럼 설치본이 아니라 확인하지 않는다
 * - available: 자동으로 설치할 수 없는 OS(서명 없는 macOS)라 받을 곳만 알린다
 */
export type UpdateState =
  | { readonly kind: "unsupported" }
  | { readonly kind: "idle" }
  | { readonly kind: "checking" }
  | { readonly kind: "latest" }
  | { readonly kind: "downloading"; readonly version: string; readonly percent: number }
  /** needsPassword: 설치할 때 OS 가 관리자 비밀번호를 묻는다(Linux deb) */
  | { readonly kind: "ready"; readonly version: string; readonly needsPassword: boolean }
  | { readonly kind: "available"; readonly version: string; readonly url: string }
  | { readonly kind: "error"; readonly message: string };

/** 앱 정보. 정보 화면 머리 */
export interface AboutInfo {
  readonly version: string;
  /** "Windows" · "macOS" · "Linux" */
  readonly platform: string;
}
