import type { Locale } from "../i18n/index.js";

/**
 * 폴더 경로 복사에 붙이는 꼬리표. 노트의 "제목 (n_…)" 처럼 AI 가 붙여 넣은 글을 DevNote 폴더로 알아보게 한다.
 * 화면 언어로 붙이고, 받을 때는 언어와 상관없이 모두 뗀다
 */
const FOLDER_TAGS: Readonly<Record<Locale, string>> = { en: "DevNote folder", ko: "DevNote 폴더" };

/** "개발/Docker (DevNote 폴더)". 맨 위 폴더는 이름만이다 */
export function folderReference(path: string, locale: Locale): string {
  return `${path} (${FOLDER_TAGS[locale]})`;
}

/** 붙여 넣은 폴더 글에서 꼬리표를 뗀다. 없으면 그대로 */
export function stripFolderTag(text: string): string {
  const trimmed = text.trim();
  for (const tag of Object.values(FOLDER_TAGS)) {
    const suffix = `(${tag})`;
    if (trimmed.endsWith(suffix)) return trimmed.slice(0, -suffix.length).trimEnd();
  }
  return text;
}
