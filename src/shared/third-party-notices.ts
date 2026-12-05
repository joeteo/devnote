/** 앱에 들어간 서드파티 라이선스 고지. 빌드가 만들고(build/third-party-notices.ts) 설정 "정보" 가 보인다. */
export interface ThirdPartyNotices {
  /** 라이선스 전문. 같은 글은 한 번만 담는다 */
  readonly texts: readonly string[];
  readonly entries: readonly ThirdPartyEntry[];
}

export interface ThirdPartyEntry {
  readonly name: string;
  /** npm 패키지가 아닌 것(Electron, 글꼴)은 없다 */
  readonly version?: string;
  readonly license: string;
  /** texts 의 자리 */
  readonly text: number;
}

/** main 빌드가 out/main 에 내는 파일 이름 */
export const THIRD_PARTY_NOTICES_FILE = "third-party-notices.json";
