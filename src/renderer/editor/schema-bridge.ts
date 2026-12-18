/**
 * 저장 형식(설계서 4절)과 TipTap 편집기 HTML 사이의 변환.
 * TipTap 은 목록 항목 안에 <p> 를 두고 체크박스 목록을 data-type 으로 구분한다.
 * 저장 형식은 편집기와 무관하게 유지하므로 이 차이를 여기 한 곳에서 흡수한다.
 */

import { writeTableResults } from "@shared/table-formula/index.js";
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

/** 표 칸의 인라인 내용을 <p> 하나로 감싼다. 편집기는 칸마다 문단을 둔다. */
function wrapCellInline(cell: Element): void {
  const paragraph = document.createElement("p");
  while (cell.firstChild !== null) paragraph.appendChild(cell.firstChild);
  cell.appendChild(paragraph);
}

/** li 앞부분의 인라인 내용을 <p> 로 감싼다. 뒤에 오는 하위 목록은 그대로 둔다. */
function wrapListItemInline(item: Element): void {
  const paragraph = document.createElement("p");
  while (item.firstChild !== null && !(item.firstChild instanceof Element && LIST_TAGS.has(item.firstChild.tagName))) {
    paragraph.appendChild(item.firstChild);
  }
  item.insertBefore(paragraph, item.firstChild);
}

/** 문서 끝 각주 목록을 참조 안으로 옮긴다. 편집기에서는 참조가 내용을 품는다. */
function moveFootnotesIntoReferences(root: DocumentFragment): void {
  const section = Array.from(root.children).find((child) => child.tagName === "SECTION" && child.hasAttribute("data-footnotes"));
  const contentById = new Map<string, string>();
  for (const item of Array.from(section?.querySelectorAll("li[id]") ?? [])) contentById.set(item.id, item.innerHTML);
  section?.remove();
  for (const reference of Array.from(root.querySelectorAll("sup[data-fn]"))) {
    reference.setAttribute("data-content", contentById.get(`fn-${reference.getAttribute("data-fn") ?? ""}`) ?? "");
    reference.textContent = "";
  }
}

/** 참조가 품은 내용을 꺼내 문서 끝 목록으로. 번호는 문서 순서. */
function moveFootnotesToSection(root: DocumentFragment): void {
  const references = Array.from(root.querySelectorAll("sup[data-fn]"));
  if (references.length === 0) return;
  const list = document.createElement("ol");
  references.forEach((reference, index) => {
    const number = String(index + 1);
    const item = document.createElement("li");
    item.id = `fn-${number}`;
    item.innerHTML = reference.getAttribute("data-content") ?? "";
    list.appendChild(item);
    reference.removeAttribute("data-content");
    reference.setAttribute("data-fn", number);
    reference.textContent = number;
  });
  const section = document.createElement("section");
  section.setAttribute("data-footnotes", "");
  section.appendChild(list);
  root.appendChild(section);
}

export function storedToEditorHtml(storedBody: string): string {
  const root = containerOf(storedBody).content;
  moveFootnotesIntoReferences(root);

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
  for (const cell of Array.from(root.querySelectorAll("th, td"))) wrapCellInline(cell);

  const holder = document.createElement("div");
  holder.appendChild(root);
  return holder.innerHTML;
}

/** li·표 칸 안의 <p> 를 풀어 인라인으로 되돌린다. 문단이 여럿이면 <br> 로 잇는다. */
function unwrapParagraphs(item: Element): void {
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

/** 수식으로 읽히지 않게 앞에 붙인 ' 는 칸을 고치는 동안만 보인다(table-formula) */
function dropEscapeApostrophe(cell: Element): void {
  if (cell.hasAttribute("data-formula") || !(cell.textContent ?? "").startsWith("'=")) return;
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const first = walker.nextNode();
  if (first !== null && first.textContent?.startsWith("'")) first.textContent = first.textContent.slice(1);
}

/**
 * 편집기 표를 저장 형식으로. 칸 문단을 풀고, 맨 위의 머리글 칸만으로 된 행은 thead 로 옮긴다.
 * 본문 행이 하나도 없으면 tbody 를 비울 수 없어 그대로 둔다.
 */
function restoreStoredTable(table: Element): void {
  for (const attribute of Array.from(table.attributes)) table.removeAttribute(attribute.name);
  for (const colgroup of directChildren(table, "COLGROUP")) colgroup.remove();
  for (const cell of Array.from(table.querySelectorAll("th, td"))) {
    unwrapParagraphs(cell);
    cell.removeAttribute("style");
    dropEscapeApostrophe(cell);
  }
  // 고치는 중인 수식 칸은 편집기에 식이 보이므로 저장할 때 결과로 되돌린다
  writeTableResults(table);

  const rows = Array.from(table.querySelectorAll("tr"));
  const headerRows: Element[] = [];
  for (const row of rows) {
    const cells = Array.from(row.children);
    if (cells.length === 0 || !cells.every((cell) => cell.tagName === "TH")) break;
    headerRows.push(row);
  }
  const bodyRows = rows.slice(headerRows.length);
  if (bodyRows.length === 0) return;

  table.replaceChildren();
  if (headerRows.length > 0) {
    const head = document.createElement("thead");
    head.append(...headerRows);
    table.appendChild(head);
  }
  const body = document.createElement("tbody");
  body.append(...bodyRows);
  table.appendChild(body);
}

const STORED_IMAGE_ATTRIBUTES = new Set(["src", "width", "height", "alt"]);

/** 편집기 이미지 블록을 저장 형식으로. 빈 캡션은 뺀다. src 는 main 이 저장할 때 노트 위치에 맞춰 다시 쓴다. */
function restoreStoredFigure(figure: Element): void {
  for (const image of directChildren(figure, "IMG")) {
    for (const attribute of Array.from(image.attributes)) {
      if (!STORED_IMAGE_ATTRIBUTES.has(attribute.name)) image.removeAttribute(attribute.name);
    }
  }
  removeEmptyCaption(figure);
}

function removeEmptyCaption(figure: Element): void {
  for (const caption of directChildren(figure, "FIGCAPTION")) {
    if (caption.innerHTML.trim() === "") caption.remove();
  }
}

export function editorToStoredHtml(editorHtml: string): string {
  const root = containerOf(editorHtml).content;
  for (const figure of Array.from(root.querySelectorAll("figure[data-img]"))) restoreStoredFigure(figure);
  for (const figure of Array.from(root.querySelectorAll("figure[data-diagram]"))) removeEmptyCaption(figure);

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
    for (const attribute of Array.from(list.attributes)) {
      // 번호 목록의 시작 번호만 남긴다(1 이면 편집기가 쓰지 않는다)
      if (list.tagName !== "OL" || attribute.name !== "start") list.removeAttribute(attribute.name);
    }
  }

  // 접기 글의 내용 칸은 편집기에만 있다. 저장 형식은 summary 뒤에 블록을 바로 둔다
  for (const content of Array.from(root.querySelectorAll('details > div[data-type="detailsContent"]'))) content.replaceWith(...Array.from(content.childNodes));

  for (const item of Array.from(root.querySelectorAll("li"))) unwrapParagraphs(item);
  for (const table of Array.from(root.querySelectorAll("table"))) restoreStoredTable(table);
  moveFootnotesToSection(root);

  const holder = document.createElement("div");
  holder.appendChild(root);
  return holder.innerHTML;
}
