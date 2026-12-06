/** 라이선스 고지. 빌드가 만들고(scripts/third-party-notices.ts) 설정 "정보" 의 라이선스 창이 보인다. */
export interface LicenseBundle {
  /** DevNote 자신의 라이선스 전문(저장소의 LICENSE) */
  readonly app: string;
  readonly thirdParty: ThirdPartyNotices;
}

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

/** 화면 빌드가 out/renderer 에 내는 파일 이름 */
export const LICENSE_BUNDLE_FILE = "licenses.json";
