import { articleAttributeOf, setArticleAttribute, type NoteLocation } from "./article-attribute.js";
import type { NoteDocument } from "./note-document.js";
import { useTreeStore } from "../tree/tree-store.js";

/** 노트 페이지 방향(설계서 9.1). 저장은 article 의 data-page="landscape", 세로는 값을 쓰지 않는다 */
export type PageOrientation = "portrait" | "landscape";

const PAGE_ATTRIBUTE = "data-page";

export function pageOf(document: NoteDocument): PageOrientation {
  return articleAttributeOf(document, PAGE_ATTRIBUTE) === "landscape" ? "landscape" : "portrait";
}

const PAGE_VIEW_ATTRIBUTE = "data-page-view";

/** 페이지 구분 표시를 켠 노트인가(설계서 9.1). 저장은 data-page-view="on", 꺼짐은 값을 쓰지 않는다 */
export function pageViewOf(document: NoteDocument): boolean {
  return articleAttributeOf(document, PAGE_VIEW_ATTRIBUTE) === "on";
}

/** 노트의 페이지 구분 표시를 켜고 끈다. 트리 우클릭 메뉴가 바뀐 값을 보게 트리를 다시 읽는다 */
export async function setNotePageView(note: NoteLocation, on: boolean): Promise<void> {
  await setArticleAttribute(note, PAGE_VIEW_ATTRIBUTE, on ? "on" : null);
  await useTreeStore.getState().reload();
}

/** 노트의 페이지 방향을 바꾸고, 트리 우클릭 메뉴가 바뀐 방향을 보게 트리를 다시 읽는다 */
export async function setNotePage(note: NoteLocation, page: PageOrientation): Promise<void> {
  await setArticleAttribute(note, PAGE_ATTRIBUTE, page === "landscape" ? "landscape" : null);
  await useTreeStore.getState().reload();
}
