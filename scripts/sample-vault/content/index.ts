/**
 * 첫 실행 샘플 노트의 내용(설계서 "첫 실행 샘플 노트"). 읽으면서 기능을 발견하도록 기능을 실제로 써 둔다.
 * author.spec.ts 가 언어마다 이 내용으로 앱에서 노트를 만들어 resources/sample-vault/<언어> 에 담는다
 */
import type { Locale } from "../../../src/shared/i18n/index.js";
import { en } from "./en.js";
import { ko } from "./ko.js";
import type { SampleContent } from "./types.js";

export type { SampleContent } from "./types.js";

export const SAMPLE_CONTENT: Readonly<Record<Locale, SampleContent>> = { en, ko };

/** 둘러보기 노트 본문. figure 는 앱 화면 캡처, linkedId 는 링크할 노트 */
export function mainBody(content: SampleContent, figure: string, linkedId: string): string {
  return content.main.replace("__FIGURE__", () => figure).replaceAll("__LINKED_ID__", linkedId);
}

export function linkedBody(content: SampleContent, mainId: string): string {
  return content.linked.replace("__MAIN_ID__", mainId);
}
