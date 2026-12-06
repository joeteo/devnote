import type { Locale } from "@shared/i18n/index.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";

/**
 * 화면 언어를 바꾼다. 편집 중인 노트를 저장하고 설정에 적은 뒤 창을 다시 읽는다 —
 * 모든 문구·메뉴·편집기 확장이 새 언어로 다시 만들어진다. main 의 메뉴·대화 상자는 설정이 바뀔 때 따라간다
 */
export async function changeLanguage(locale: Locale): Promise<void> {
  if (locale === window.devnote.app.locale) return;
  await flushAllPendingSaves();
  await window.devnote.app.updateSettings({ language: locale });
  window.location.reload();
}
