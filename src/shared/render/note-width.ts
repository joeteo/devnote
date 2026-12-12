import type { PageOrientation } from "../schema/document-meta.js";

/** 노트 본문의 최대 폭(px). editor.css `.note-sheet`·export-page.css `.export-note` 의 max-width 와 같아야 한다 */
export const NOTE_WIDTH = 720;

/** 가로 페이지 노트의 본문 폭(px). editor.css·export-page.css 의 `[data-page="landscape"]` 와 같아야 한다 */
export const LANDSCAPE_NOTE_WIDTH = 1080;

export function noteWidthOf(page: PageOrientation): number {
  return page === "landscape" ? LANDSCAPE_NOTE_WIDTH : NOTE_WIDTH;
}
