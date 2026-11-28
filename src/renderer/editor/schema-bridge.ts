/**
 * 저장 형식(설계서 4절)과 TipTap 편집기 HTML 사이의 변환.
 * TipTap 은 목록 항목 안에 <p> 를 두고 체크박스 목록을 data-type 으로 구분한다.
 * 저장 형식은 편집기와 무관하게 유지하므로 이 차이를 여기 한 곳에서 흡수한다.
 */

import { rgbToHex } from "./css-color.js";

const LIST_TAGS = new Set(["UL", "OL"]);

function containerOf(html: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
}

function directChildren(element: Element, tagName: string): Element[] {
  return Array.from(element.children).filter((child) => child.tagName === tagName);
}

/** li 앞부분의 인라인 내용을 <p> 로 감싼다. 뒤에 오는 하위 목록은 그대로 둔다. */
function wrapListItemInline(item: Element): void {
  const paragraph = document.createElement("p");
  while (item.firstChild !== null && !(item.firstChild instanceof Element && LIST_TAGS.has(item.firstChild.tagName))) {
    paragraph.appendChild(item.firstChild);
  }
  item.insertBefore(paragraph, item.firstChild);
}

export function storedToEditorHtml(storedBody: string): string {
  const root = containerOf(storedBody).content;

  for (const list of Array.from(root.querySelectorAll("ul"))) {
    const items = directChildren(list, "LI");
    if (!items.some((item) => item.hasAttribute("data-checked"))) continue;
    list.setAttribute("data-type", "taskList");
    for (const item of items) {
      item.setAttribute("data-type", "taskItem");
      item.setAttribute("data-checked", item.getAttribute("data-checked") === "true" ? "true" : "false");
    }
  }

  for (const item of Array.from(root.querySelectorAll("li"))) wrapListItemInline(item);

  const holder = document.createElement("div");
  holder.appendChild(root);
  return holder.innerHTML;
}

/** li 안의 <p> 를 풀어 인라인으로 되돌린다. 문단이 여럿이면 <br> 로 잇는다. */
function unwrapListItemParagraphs(item: Element): void {
  let previousWasParagraph = false;
  for (const child of Array.from(item.childNodes)) {
    if (!(child instanceof Element) || child.tagName !== "P") {
      previousWasParagraph = false;
      continue;
    }
    if (previousWasParagraph) item.insertBefore(document.createElement("br"), child);
    while (child.firstChild !== null) item.insertBefore(child.firstChild, child);
    child.remove();
    previousWasParagraph = true;
  }
}

/** 편집기가 DOM 으로 내보낼 때 색이 rgb() 로 바뀐다. 저장 형식은 팔레트 값(#rrggbb)을 쓴다. */
function restorePaletteColors(element: Element): void {
  const raw = element.getAttribute("style");
  if (raw === null) return;
  const declarations = raw
    .split(";")
    .map((declaration) => declaration.trim())
    .filter((declaration) => declaration !== "")
    .map((declaration) => {
      const separator = declaration.indexOf(":");
      if (separator === -1) return declaration;
      const property = declaration.slice(0, separator).trim();
      return `${property}: ${rgbToHex(declaration.slice(separator + 1).trim())}`;
    });
  element.setAttribute("style", declarations.join("; "));
}

export function editorToStoredHtml(editorHtml: string): string {
  const root = containerOf(editorHtml).content;

  for (const element of Array.from(root.querySelectorAll("[style]"))) restorePaletteColors(element);

  for (const item of Array.from(root.querySelectorAll('li[data-type="taskItem"]'))) {
    for (const label of directChildren(item, "LABEL")) label.remove();
    for (const wrapper of directChildren(item, "DIV")) {
      while (wrapper.firstChild !== null) item.insertBefore(wrapper.firstChild, wrapper);
      wrapper.remove();
    }
    item.removeAttribute("data-type");
  }

  for (const list of Array.from(root.querySelectorAll("ul, ol"))) {
    for (const attribute of Array.from(list.attributes)) list.removeAttribute(attribute.name);
  }

  for (const item of Array.from(root.querySelectorAll("li"))) unwrapListItemParagraphs(item);

  const holder = document.createElement("div");
  holder.appendChild(root);
  return holder.innerHTML;
}
