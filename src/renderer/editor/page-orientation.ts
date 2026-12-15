import { articleAttributeOf, setArticleAttribute, type NoteLocation } from "./article-attribute.js";
import type { NoteDocument } from "./note-document.js";
import { useTreeStore } from "../tree/tree-store.js";

/** 노트 페이지 방향(설계서 9.1). 저장은 article 의 data-page="landscape", 세로는 값을 쓰지 않는다 */
export type PageOrientation = "portrait" | "landscape";

const PAGE_ATTRIBUTE = "data-page";

export function pageOf(document: NoteDocument): PageOrientation {
  return articleAttributeOf(document, PAGE_ATTRIBUTE) === "landscape" ? "landscape" : "portrait";
}

/** 노트의 페이지 방향을 바꾸고, 트리 우클릭 메뉴가 바뀐 방향을 보게 트리를 다시 읽는다 */
export async function setNotePage(note: NoteLocation, page: PageOrientation): Promise<void> {
  await setArticleAttribute(note, PAGE_ATTRIBUTE, page === "landscape" ? "landscape" : null);
  await useTreeStore.getState().reload();
}
